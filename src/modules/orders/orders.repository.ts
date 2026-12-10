import type {
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  Prisma,
} from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import type { Transaction } from '@/lib/db';

import { OPEN_ORDER_STATUSES, ORDER_NUMBER_LOCK } from './orders.constants';

/** Holds the numbering lock until the transaction ends, so orders are numbered one at a time. */
export async function lockOrderNumbering(tx: Transaction): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ORDER_NUMBER_LOCK})`;
}

/** The highest order number with the prefix. Sequences have equal digits until 9999 a day. */
export async function findLastOrderNumber(tx: Transaction, prefix: string): Promise<string | null> {
  const [row] = await tx.$queryRaw<{ number: string }[]>`
    SELECT number FROM orders WHERE number LIKE ${`${prefix}%`}
    ORDER BY length(number) DESC, number DESC LIMIT 1`;
  return row?.number ?? null;
}

export async function insertOrder(
  tx: Transaction,
  data: Prisma.OrderUncheckedCreateInput,
): Promise<{ id: string; number: string }> {
  return tx.order.create({ data, select: { id: true, number: true } });
}

export async function insertReservations(
  tx: Transaction,
  rows: Prisma.StockReservationCreateManyInput[],
): Promise<void> {
  if (rows.length > 0) await tx.stockReservation.createMany({ data: rows });
}

const withLatestPayment = {
  payments: { orderBy: { createdAt: 'desc' }, take: 1 },
} as const satisfies Prisma.OrderInclude;

export type OrderWithLatestPayment = Prisma.OrderGetPayload<{ include: typeof withLatestPayment }>;

export async function findOrderByIdempotencyKey(
  key: string,
): Promise<OrderWithLatestPayment | null> {
  return prisma.order.findUnique({ where: { idempotencyKey: key }, include: withLatestPayment });
}

export async function insertPayment(data: Prisma.PaymentUncheckedCreateInput): Promise<void> {
  await prisma.payment.create({ data });
}

/** Locks the order row until the transaction ends; null when there is none. */
export async function lockOrder(
  tx: Transaction,
  id: string,
): Promise<{ number: string; status: OrderStatus } | null> {
  const [row] = await tx.$queryRaw<{ number: string; status: OrderStatus }[]>`
    SELECT number, status FROM orders WHERE id = ${id}::uuid FOR UPDATE`;
  return row ?? null;
}

export async function updateOrder(
  tx: Transaction,
  id: string,
  data: Prisma.OrderUncheckedUpdateInput,
): Promise<void> {
  await tx.order.update({ where: { id }, data });
}

export type HeldReservation = { id: string; variantId: string; quantity: number; poolId: string };

/** The order's reservations not yet released, with the pool each variant draws from now. */
export async function findHeldReservations(
  tx: Transaction,
  orderId: string,
): Promise<HeldReservation[]> {
  const rows = await tx.stockReservation.findMany({
    where: { orderId, releasedAt: null },
    select: {
      id: true,
      variantId: true,
      quantity: true,
      variant: { select: { stockPoolId: true } },
    },
  });
  return rows.map(({ variant, ...row }) => ({ ...row, poolId: variant.stockPoolId }));
}

export async function markReservationsReleased(
  tx: Transaction,
  ids: string[],
  at: Date,
): Promise<void> {
  await tx.stockReservation.updateMany({ where: { id: { in: ids } }, data: { releasedAt: at } });
}

/** Ids of orders shipped (or delivered) before `before` and not completed, oldest first. */
export async function findShippedOrdersBefore(before: Date, limit: number): Promise<string[]> {
  const rows = await prisma.order.findMany({
    where: { status: { in: ['shipped', 'delivered'] }, shippedAt: { lt: before } },
    select: { id: true },
    orderBy: [{ shippedAt: 'asc' }, { id: 'asc' }],
    take: limit,
  });
  return rows.map(({ id }) => id);
}

/** Orders still waiting for payment that were placed before `before`, oldest first. */
export async function findUnpaidOrdersBefore(
  before: Date,
  limit: number,
): Promise<OrderWithLatestPayment[]> {
  return prisma.order.findMany({
    where: { status: 'pending_payment', createdAt: { lte: before } },
    include: withLatestPayment,
    orderBy: { createdAt: 'asc' },
    take: limit,
  });
}

export type PaymentRecord = {
  id: string;
  orderId: string;
  status: PaymentStatus;
  amount: bigint;
};

export async function findPaymentByRef(
  tx: Transaction,
  provider: PaymentProvider,
  providerRef: string,
): Promise<PaymentRecord | null> {
  return tx.payment.findUnique({
    where: { provider_providerRef: { provider, providerRef } },
    select: { id: true, orderId: true, status: true, amount: true },
  });
}

export async function updatePayment(
  tx: Transaction,
  id: string,
  data: Prisma.PaymentUncheckedUpdateInput,
): Promise<void> {
  await tx.payment.update({ where: { id }, data });
}

/** The order's reservations that gave their stock back, with each variant's pool now. */
export async function findReleasedReservations(
  tx: Transaction,
  orderId: string,
): Promise<HeldReservation[]> {
  const rows = await tx.stockReservation.findMany({
    where: { orderId, releasedAt: { not: null } },
    select: {
      id: true,
      variantId: true,
      quantity: true,
      variant: { select: { stockPoolId: true } },
    },
  });
  return rows.map(({ variant, ...row }) => ({ ...row, poolId: variant.stockPoolId }));
}

export async function markReservationsHeld(tx: Transaction, ids: string[]): Promise<void> {
  await tx.stockReservation.updateMany({ where: { id: { in: ids } }, data: { releasedAt: null } });
}

export async function countPhysicalItems(tx: Transaction, orderId: string): Promise<number> {
  return tx.orderItem.count({ where: { orderId, type: 'physical' } });
}

/** Runs `work` so that when it throws, only its own changes are undone, not the transaction's. */
export async function withSavepoint<T>(tx: Transaction, work: () => Promise<T>): Promise<T> {
  await tx.$executeRaw`SAVEPOINT order_work`;
  try {
    const result = await work();
    await tx.$executeRaw`RELEASE SAVEPOINT order_work`;
    return result;
  } catch (error) {
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT order_work`;
    throw error;
  }
}

/** Payments still pending that were started before `before`, least recently checked first. */
export async function findPendingPaymentsBefore(
  provider: PaymentProvider,
  before: Date,
  limit: number,
): Promise<{ providerRef: string }[]> {
  return prisma.payment.findMany({
    where: { provider, status: 'pending', createdAt: { lte: before } },
    select: { providerRef: true },
    orderBy: { updatedAt: 'asc' },
    take: limit,
  });
}

/** Notes that the payment was checked, so the next run asks about the others first. */
export async function touchPayment(provider: PaymentProvider, providerRef: string): Promise<void> {
  await prisma.payment.update({
    where: { provider_providerRef: { provider, providerRef } },
    data: { updatedAt: new Date() },
  });
}

export async function updatePaymentStatus(
  id: string,
  status: 'pending' | 'paid' | 'expired' | 'failed',
): Promise<void> {
  await prisma.payment.update({ where: { id }, data: { status } });
}

const withItemsAndPayment = {
  items: { orderBy: { createdAt: 'asc' } },
  payments: { orderBy: { createdAt: 'desc' }, take: 1 },
} as const satisfies Prisma.OrderInclude;

export type OrderWithItems = Prisma.OrderGetPayload<{ include: typeof withItemsAndPayment }>;

export async function findOrderWithItems(id: string): Promise<OrderWithItems | null> {
  return prisma.order.findUnique({ where: { id }, include: withItemsAndPayment });
}

export async function findOrderWithItemsByNumber(number: string): Promise<OrderWithItems | null> {
  return prisma.order.findUnique({ where: { number }, include: withItemsAndPayment });
}

/** How many of the user's orders are still in progress. */
export function countOpenOrdersOfUser(tx: Transaction, userId: string): Promise<number> {
  return tx.order.count({ where: { userId, status: { in: [...OPEN_ORDER_STATUSES] } } });
}

/** Every order of the user with its items and all its payments (newest first), oldest order first. */
export async function findOrdersOfUserWithItems(userId: string): Promise<OrderWithItems[]> {
  return prisma.order.findMany({
    where: { userId },
    include: {
      items: { orderBy: { createdAt: 'asc' } },
      payments: { orderBy: { createdAt: 'desc' } },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
}

const listItem = {
  id: true,
  number: true,
  status: true,
  total: true,
  createdAt: true,
  items: { select: { nameSnapshot: true, quantity: true }, orderBy: { createdAt: 'asc' } },
} as const satisfies Prisma.OrderSelect;

export type OrderListRow = Prisma.OrderGetPayload<{ select: typeof listItem }>;

/** A page of the user's orders, newest first, with how many there are in all. */
export async function findOrdersOfUser(
  userId: string,
  page: { skip: number; take: number },
): Promise<{ rows: OrderListRow[]; total: number }> {
  const where = { userId };
  // Not one transaction: its connection can't run the items query alongside the orders one.
  const [rows, total] = await Promise.all([
    prisma.order.findMany({
      where,
      select: listItem,
      // The id breaks ties, so pages never repeat or skip an order.
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      ...page,
    }),
    prisma.order.count({ where }),
  ]);
  return { rows, total };
}

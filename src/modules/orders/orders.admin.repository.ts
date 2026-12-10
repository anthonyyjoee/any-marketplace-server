import type { OrderStatus, Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import type { Transaction } from '@/lib/db';

import type { AdminOrderSort } from './orders.constants';

const adminListItem = {
  id: true,
  number: true,
  status: true,
  createdAt: true,
  paidAt: true,
  userId: true,
  name: true,
  email: true,
  total: true,
  items: { select: { type: true, quantity: true } },
} as const satisfies Prisma.OrderSelect;

export type AdminOrderListRow = Prisma.OrderGetPayload<{ select: typeof adminListItem }>;

export type AdminOrderFilters = {
  q?: string;
  status?: Prisma.OrderWhereInput['status'];
  type?: 'physical' | 'digital';
  /** Placed at or after this instant. */
  from?: Date;
  /** Placed before this instant. */
  before?: Date;
  /** Placed by this account. */
  userId?: string;
};

const ORDER_BY: Record<AdminOrderSort, Prisma.OrderOrderByWithRelationInput> = {
  'createdAt:desc': { createdAt: 'desc' },
  'createdAt:asc': { createdAt: 'asc' },
  'total:desc': { total: 'desc' },
  'total:asc': { total: 'asc' },
};

function whereFor(filters: AdminOrderFilters): Prisma.OrderWhereInput {
  const { q, status, type, from, before, userId } = filters;
  const contains = { contains: q, mode: 'insensitive' } as const;
  return {
    ...(status && { status }),
    ...(userId && { userId }),
    ...(type === 'physical' && { items: { some: { type: 'physical' } } }),
    ...(type === 'digital' && { items: { none: { type: 'physical' } } }),
    ...((from ?? before) && {
      createdAt: { ...(from && { gte: from }), ...(before && { lt: before }) },
    }),
    ...(q && { OR: [{ number: contains }, { name: contains }, { email: contains }] }),
  };
}

/** A page of orders matching the filters, with how many match in all. */
export async function findAdminOrders(
  filters: AdminOrderFilters,
  sort: AdminOrderSort,
  page: { skip: number; take: number },
): Promise<{ rows: AdminOrderListRow[]; total: number }> {
  const where = whereFor(filters);
  // Not one transaction: its connection can't run the items query alongside the orders one.
  const [rows, total] = await Promise.all([
    prisma.order.findMany({
      where,
      select: adminListItem,
      // The id breaks ties, so pages never repeat or skip an order.
      orderBy: [ORDER_BY[sort], { id: 'asc' }],
      ...page,
    }),
    prisma.order.count({ where }),
  ]);
  return { rows, total };
}

export type LockedOrder = { id: string; number: string; status: OrderStatus };

/** The order with this number, locked until the transaction ends; null when there is none. */
export async function lockOrderByNumber(
  tx: Transaction,
  number: string,
): Promise<LockedOrder | null> {
  const [row] = await tx.$queryRaw<LockedOrder[]>`
    SELECT id, number, status FROM orders WHERE number = ${number} FOR UPDATE`;
  return row ?? null;
}

import type { Prisma, RefundStatus } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import type { Transaction } from '@/lib/db';

export type PaidPayment = {
  id: string;
  provider: 'xendit' | 'fake';
  providerRef: string;
  amount: bigint;
};

/** The order's paid payment, the one refunds give back; null when it has none. */
export async function findPaidPayment(
  tx: Transaction,
  orderId: string,
): Promise<PaidPayment | null> {
  return tx.payment.findFirst({
    where: { orderId, status: 'paid' },
    select: { id: true, provider: true, providerRef: true, amount: true },
    orderBy: { createdAt: 'desc' },
  });
}

/** How much of the payment its refunds in these statuses give back, together. */
export async function sumRefunds(
  tx: Transaction,
  paymentId: string,
  statuses: RefundStatus[],
): Promise<bigint> {
  const { _sum } = await tx.refund.aggregate({
    where: { paymentId, status: { in: statuses } },
    _sum: { amount: true },
  });
  return _sum.amount ?? 0n;
}

export async function insertRefund(
  tx: Transaction,
  data: Prisma.RefundUncheckedCreateInput,
): Promise<string> {
  const { id } = await tx.refund.create({ data, select: { id: true } });
  return id;
}

export async function updateRefund(
  tx: Transaction,
  id: string,
  data: Prisma.RefundUncheckedUpdateInput,
): Promise<void> {
  await tx.refund.update({ where: { id }, data });
}

export type RefundRecord = {
  id: string;
  status: RefundStatus;
  paymentId: string;
  payment: { orderId: string; provider: 'xendit' | 'fake' };
};

/** The refund with this id, locked until the transaction ends; null when there is none. */
export async function lockRefund(tx: Transaction, id: string): Promise<RefundRecord | null> {
  const [locked] = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM refunds WHERE id = ${id}::uuid FOR UPDATE`;
  if (!locked) return null;
  return tx.refund.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      paymentId: true,
      payment: { select: { orderId: true, provider: true } },
    },
  });
}

const refundRow = {
  id: true,
  amount: true,
  reason: true,
  method: true,
  status: true,
  createdAt: true,
  createdBy: { select: { id: true, name: true } },
} as const satisfies Prisma.RefundSelect;

export type RefundRow = Prisma.RefundGetPayload<{ select: typeof refundRow }>;

/** Every refund of the order's payments, oldest first. */
export async function findRefundsOfOrder(orderId: string): Promise<RefundRow[]> {
  return prisma.refund.findMany({
    where: { payment: { orderId } },
    select: refundRow,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
}

import type { Prisma } from '@/generated/prisma/client';
import type { Transaction } from '@/lib/db';

import { ORDER_NUMBER_LOCK } from './orders.constants';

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

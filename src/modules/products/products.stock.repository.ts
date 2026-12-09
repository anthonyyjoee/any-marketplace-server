import type { Transaction } from '@/lib/db';

/**
 * Takes `quantity` from a stock pool only if it holds that many: one conditional update, so two
 * checkouts can't both take the last unit. The stock left, or null when there wasn't enough.
 */
export async function takeFromPool(
  tx: Transaction,
  poolId: string,
  quantity: number,
): Promise<number | null> {
  const [pool] = await tx.stockPool.updateManyAndReturn({
    where: { id: poolId, stock: { gte: quantity } },
    data: { stock: { decrement: quantity } },
    select: { stock: true },
  });
  return pool?.stock ?? null;
}

/** Puts `quantity` back into a stock pool; the stock it then holds. */
export async function giveBackToPool(
  tx: Transaction,
  poolId: string,
  quantity: number,
): Promise<number> {
  const pool = await tx.stockPool.update({
    where: { id: poolId },
    data: { stock: { increment: quantity } },
    select: { stock: true },
  });
  return pool.stock;
}

import type { Transaction } from '@/lib/db';
import { AppError } from '@/lib/errors/app-error';
import { recordAudit } from '@/modules/audit/audit.service';

import { giveBackToPool, takeFromPool } from './products.stock.repository';

/** Units of a variant an order takes from (or gives back to) the variant's stock pool. */
export type StockLine = { variantId: string; poolId: string; quantity: number };

type StockContext = { actorId: string | null; orderNumber: string };

/** Lines grouped by pool, in pool order, so concurrent orders lock pools in the same order. */
function byPool(lines: StockLine[]): StockLine[] {
  const pools = new Map<string, StockLine>();
  for (const line of lines) {
    const pool = pools.get(line.poolId);
    pools.set(line.poolId, pool ? { ...pool, quantity: pool.quantity + line.quantity } : line);
  }
  return [...pools.values()].sort((a, b) => a.poolId.localeCompare(b.poolId));
}

/**
 * Takes an order's stock: each pool once for all its lines, all or nothing (CHK-3). Throws
 * OUT_OF_STOCK naming a variant whose pool hasn't enough, which rolls the transaction back. Each
 * pool's change is in the audit log, under the first variant that drew from it.
 */
export async function takeStock(
  tx: Transaction,
  lines: StockLine[],
  context: StockContext,
): Promise<void> {
  for (const { variantId, poolId, quantity } of byPool(lines)) {
    const left = await takeFromPool(tx, poolId, quantity);
    if (left === null) {
      throw new AppError('OUT_OF_STOCK', 409, 'Not enough in stock', { variantId });
    }
    await recordAudit(tx, {
      actorId: context.actorId,
      entity: 'product_variant',
      entityId: variantId,
      action: 'stock.update',
      before: { stock: left + quantity },
      after: { stock: left, orderNumber: context.orderNumber },
    });
  }
}

/**
 * Gives an order's stock back (it was cancelled or its reservation expired): each pool once, with
 * an audit record. The caller makes sure it happens once per reservation.
 */
export async function returnStock(
  tx: Transaction,
  lines: StockLine[],
  context: StockContext,
): Promise<void> {
  for (const { variantId, poolId, quantity } of byPool(lines)) {
    const stock = await giveBackToPool(tx, poolId, quantity);
    await recordAudit(tx, {
      actorId: context.actorId,
      entity: 'product_variant',
      entityId: variantId,
      action: 'stock.update',
      before: { stock: stock - quantity },
      after: { stock, orderNumber: context.orderNumber },
    });
  }
}

import type { Transaction } from '@/lib/db';
import type { Localized } from '@/lib/localized';
import { logger } from '@/lib/logger';
import { LOW_KEY_THRESHOLD } from '@/modules/products/products.constants';

import {
  assignKeys,
  countUnusedKeys,
  findKeyItems,
  findKeyStockOfOrder,
} from './downloads.repository';

export type KeyAssignment = {
  /** Keys given out by this run. */
  assigned: number;
  /** Items that got fewer keys than units bought: the pool ran out (DIG-3). */
  short: { orderItemId: string; missing: number }[];
  /** Products left with fewer unused keys than LOW_KEY_THRESHOLD. */
  low: { productId: string; left: number }[];
};

/**
 * Gives each license-key item of a paid order one unused key per unit (DIG-3), in the caller's
 * transaction. Safe to run twice: an item gets only the keys it is still missing. Running out is
 * logged as an error, and running low as a warning, for the admin to add keys.
 */
export async function assignLicenseKeys(
  tx: Transaction,
  orderId: string,
  now: Date,
): Promise<KeyAssignment> {
  const result: KeyAssignment = { assigned: 0, short: [], low: [] };
  const products = new Set<string>();
  for (const item of await findKeyItems(tx, orderId)) {
    const wanted = item.quantity - item.assigned;
    if (wanted <= 0) continue;
    const got = await assignKeys(tx, item, wanted, now);
    result.assigned += got;
    if (got < wanted) result.short.push({ orderItemId: item.id, missing: wanted - got });
    products.add(item.productId);
  }
  for (const productId of products) {
    const left = await countUnusedKeys(tx, productId);
    if (left < LOW_KEY_THRESHOLD) result.low.push({ productId, left });
  }
  if (result.short.length > 0) {
    logger.error({ orderId, short: result.short }, 'license keys ran out for a paid order');
  }
  if (result.low.length > 0) logger.warn({ low: result.low }, 'license keys running low');
  return result;
}

export type LowKeyStock = { productId: string; name: Localized; left: number };

/**
 * The order's license-key products that have fewer than LOW_KEY_THRESHOLD unused keys now, for
 * the admin's warning; empty once keys have been added.
 */
export async function getLowKeyStock(orderId: string): Promise<LowKeyStock[]> {
  const stock = await findKeyStockOfOrder(orderId);
  return stock
    .filter((product) => product.left < LOW_KEY_THRESHOLD)
    .map(({ productId, nameId, nameEn, left }) => ({
      productId,
      name: { id: nameId, en: nameEn },
      left,
    }));
}

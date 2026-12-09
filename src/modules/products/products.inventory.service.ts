import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors/app-error';
import { fromApiAmount, toApiAmount } from '@/lib/money';
import { productTags, revalidateStore } from '@/lib/revalidate';
import { recordAudit } from '@/modules/audit/audit.service';

import type { SetPriceInput, SetStockInput } from './products.inventory.schemas';
import { lockVariant, updatePoolStock, updateVariantPrices } from './products.repository';
import type { ProductDetail } from './products.repository';
import { compareAtPriceProblem, findVariant, invalid } from './products.rules';
import { getProduct } from './products.service';

// Price and stock changes: each is saved with its audit log record, or neither is (ADM-7).

export type VariantRef = { productId: string; variantId: string };

function variantGone(): AppError {
  return new AppError('NOT_FOUND', 404, 'Variant not found');
}

/** An amount for the audit log: rupiah as a number, or null. */
export function toAmountOrNull(amount: bigint | null): number | null {
  return amount === null ? null : toApiAmount(amount);
}

/** Sets a variant's price and compare-at price; the compare-at price must be above the price. */
export async function setVariantPrice(
  { productId, variantId }: VariantRef,
  input: SetPriceInput,
  actorId: string,
): Promise<ProductDetail> {
  findVariant(await getProduct(productId), variantId);
  const problem = compareAtPriceProblem(input.price, input.compareAtPrice, 'body.compareAtPrice');
  if (problem) throw invalid(problem.path, problem.message);

  const after = {
    price: fromApiAmount(input.price),
    compareAtPrice: input.compareAtPrice === null ? null : fromApiAmount(input.compareAtPrice),
  };
  const changed = await prisma.$transaction(async (tx) => {
    const before = await lockVariant(tx, variantId);
    if (!before) throw variantGone();
    if (before.price === after.price && before.compareAtPrice === after.compareAtPrice) {
      return false;
    }
    await updateVariantPrices(tx, variantId, after);
    await recordAudit(tx, {
      actorId,
      entity: 'product_variant',
      entityId: variantId,
      action: 'price.update',
      before: {
        price: toApiAmount(before.price),
        compareAtPrice: toAmountOrNull(before.compareAtPrice),
      },
      after: { price: input.price, compareAtPrice: input.compareAtPrice },
    });
    return true;
  });
  if (changed) void revalidateStore(productTags(productId));
  return getProduct(productId);
}

/**
 * Sets a physical variant's stock, if it is still what the admin saw: a checkout may have
 * changed it since, and overwriting would undo the sale (STOCK_CHANGED instead).
 */
export async function setVariantStock(
  { productId, variantId }: VariantRef,
  input: SetStockInput,
  actorId: string,
): Promise<ProductDetail> {
  const product = await getProduct(productId);
  findVariant(product, variantId);
  if (product.type === 'digital') throw invalid('body.stock', 'Digital products have no stock');

  const changed = await prisma.$transaction(async (tx) => {
    const before = await lockVariant(tx, variantId);
    if (!before) throw variantGone();
    if (before.stock !== input.expectedStock) {
      throw new AppError('STOCK_CHANGED', 409, 'The stock changed since it was read', {
        stock: before.stock,
      });
    }
    if (before.stock === input.stock) return false;
    await updatePoolStock(tx, before.stockPoolId, input.stock);
    await recordAudit(tx, {
      actorId,
      entity: 'product_variant',
      entityId: variantId,
      action: 'stock.update',
      before: { stock: before.stock },
      after: { stock: input.stock },
    });
    return true;
  });
  if (changed) void revalidateStore(productTags(productId));
  return getProduct(productId);
}

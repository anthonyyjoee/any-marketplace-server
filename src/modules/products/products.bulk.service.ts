import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import type { Transaction } from '@/lib/db';
import { AppError } from '@/lib/errors/app-error';
import { fromApiAmount, toApiAmount } from '@/lib/money';
import { productTags, revalidateStore } from '@/lib/revalidate';
import { recordAudit } from '@/modules/audit/audit.service';

import type { SaveVariantsInput, VariantChange } from './products.bulk.schemas';
import { toAmountOrNull } from './products.inventory.service';
import {
  findSkuOwners,
  lockVariants,
  updatePoolStock,
  updateVariantRow,
} from './products.repository';
import type { LockedVariant, ProductDetail } from './products.repository';
import { compareAtPriceProblem, invalid, skuTaken, withUniqueGuard } from './products.rules';
import { getProduct } from './products.service';

// Many variants in one save, as the admin's variant table sends them: all of it is saved, or none,
// and price and stock changes get the same audit records as their own endpoints (ADM-7).

const at = (index: number, field: string) => `body.variants.${index}.${field}`;

/** SKU_TAKEN when a new SKU is another product's, or two of this product's variants would share one. */
async function assertSkusFree(product: ProductDetail, changes: VariantChange[]): Promise<void> {
  const after = new Map(product.variants.map(({ id, sku }) => [id, sku.toUpperCase()]));
  for (const { id, sku } of changes) if (sku !== undefined) after.set(id, sku.toUpperCase());

  const renamed = changes.flatMap(({ id, sku }, index) =>
    sku === undefined ? [] : [{ id, sku: sku.toUpperCase(), index }],
  );
  for (const { id, sku, index } of renamed) {
    const twin = [...after].some(([otherId, otherSku]) => otherId !== id && otherSku === sku);
    if (twin) throw skuTaken(at(index, 'sku'));
  }
  const owners = await findSkuOwners(renamed.map(({ sku }) => sku));
  for (const { sku, index } of renamed) {
    const owner = owners.get(sku);
    if (owner && !after.has(owner)) throw skuTaken(at(index, 'sku'));
  }
}

/** VALIDATION_ERROR when variants that share a stock pool are given different stock. */
function assertSharedStockAgrees(product: ProductDetail, changes: VariantChange[]): void {
  const poolOf = new Map(product.variants.map(({ id, stockPoolId }) => [id, stockPoolId]));
  const stocks = new Map<string, number>();
  changes.forEach(({ id, stock }, index) => {
    const pool = poolOf.get(id);
    if (stock === undefined || pool === undefined) return;
    const other = stocks.get(pool);
    if (other !== undefined && other !== stock) {
      throw invalid(at(index, 'stock'), 'Variants that share stock need the same stock');
    }
    stocks.set(pool, stock);
  });
}

/** Everything that can be refused before the transaction starts. */
async function assertValid(product: ProductDetail, changes: VariantChange[]): Promise<void> {
  const ids = new Set(product.variants.map(({ id }) => id));
  changes.forEach((change, index) => {
    if (!ids.has(change.id)) throw invalid(at(index, 'id'), 'Not a variant of this product');
    if (product.type === 'digital' && change.stock !== undefined) {
      throw invalid(at(index, 'stock'), 'Digital products have no stock');
    }
    if (change.price !== undefined) {
      const compareAt = change.compareAtPrice ?? null;
      const problem = compareAtPriceProblem(change.price, compareAt, at(index, 'compareAtPrice'));
      if (problem) throw invalid(problem.path, problem.message);
    }
  });
  assertSharedStockAgrees(product, changes);
  await assertSkusFree(product, changes);
}

/** STOCK_CHANGED, listing every variant a checkout changed since the admin read it. */
function assertStockUnchanged(changes: VariantChange[], locked: Map<string, LockedVariant>): void {
  const moved = changes.flatMap(({ id, expectedStock }) => {
    const stock = locked.get(id)?.stock;
    return expectedStock === undefined || stock === undefined || stock === expectedStock
      ? []
      : [{ id, stock }];
  });
  if (moved.length > 0) {
    throw new AppError('STOCK_CHANGED', 409, 'The stock changed since it was read', {
      variants: moved,
    });
  }
}

type SaveContext = {
  physical: boolean;
  actorId: string;
  /** Pools whose stock this save already set: variants sharing one set it once. */
  stockSet: Set<string>;
};

/** Saves one variant's change with its audit records; false when nothing differs. */
async function applyChange(
  tx: Transaction,
  change: VariantChange,
  before: LockedVariant,
  context: SaveContext,
): Promise<boolean> {
  const { id, sku, isActive, weightG, lengthCm, widthCm, heightCm } = change;
  const data: Prisma.ProductVariantUncheckedUpdateInput = {
    ...(sku !== undefined && { sku }),
    ...(isActive !== undefined && { isActive }),
    // Digital products ship nothing, so their weight and size stay empty.
    ...(context.physical && { weightG, lengthCm, widthCm, heightCm }),
  };
  const prices =
    change.price === undefined
      ? undefined
      : {
          price: fromApiAmount(change.price),
          compareAtPrice:
            change.compareAtPrice === null || change.compareAtPrice === undefined
              ? null
              : fromApiAmount(change.compareAtPrice),
        };
  const priceChanged =
    prices !== undefined &&
    (prices.price !== before.price || prices.compareAtPrice !== before.compareAtPrice);
  const { stock } = change;
  const stockChanged =
    stock !== undefined && stock !== before.stock && !context.stockSet.has(before.stockPoolId);
  if (priceChanged) Object.assign(data, prices);
  const rowChanged = Object.values(data).some((value) => value !== undefined);
  if (!rowChanged && !stockChanged) return false;

  if (rowChanged) await updateVariantRow(tx, id, data);
  if (stockChanged) {
    await updatePoolStock(tx, before.stockPoolId, stock);
    context.stockSet.add(before.stockPoolId);
  }
  const audit = { actorId: context.actorId, entity: 'product_variant', entityId: id } as const;
  if (priceChanged) {
    await recordAudit(tx, {
      ...audit,
      action: 'price.update',
      before: {
        price: toApiAmount(before.price),
        compareAtPrice: toAmountOrNull(before.compareAtPrice),
      },
      after: { price: change.price, compareAtPrice: change.compareAtPrice ?? null },
    });
  }
  if (stockChanged) {
    await recordAudit(tx, {
      ...audit,
      action: 'stock.update',
      before: { stock: before.stock },
      after: { stock: change.stock },
    });
  }
  return true;
}

/**
 * Saves the SKU, weight, size, switch, price and stock of many variants of one product in one
 * transaction. Stock is only overwritten where it is still what the admin saw.
 */
export async function saveVariants(
  productId: string,
  input: SaveVariantsInput,
  actorId: string,
): Promise<ProductDetail> {
  const product = await getProduct(productId);
  const changes = input.variants;
  await assertValid(product, changes);

  // Two variants may swap SKUs: those whose new SKU another variant has now let go of it first.
  const current = new Map(product.variants.map(({ id, sku }) => [sku.toUpperCase(), id]));
  const swapping = changes.filter(({ id, sku }) => {
    const holder = sku === undefined ? undefined : current.get(sku.toUpperCase());
    return holder !== undefined && holder !== id;
  });
  const context: SaveContext = {
    physical: product.type === 'physical',
    actorId,
    stockSet: new Set(),
  };
  const errors = { product_variants_sku_key: () => skuTaken('body.variants') };

  const changed = await withUniqueGuard(errors, () =>
    prisma.$transaction(
      async (tx) => {
        const locked = await lockVariants(
          tx,
          changes.map(({ id }) => id),
        );
        assertStockUnchanged(changes, locked);
        for (const holder of swapping) {
          const wanted = holder.sku?.toUpperCase();
          const previous = product.variants.find(({ sku }) => sku.toUpperCase() === wanted);
          if (previous) await updateVariantRow(tx, previous.id, { sku: `~${previous.id}` });
        }
        let any = false;
        for (const change of changes) {
          const before = locked.get(change.id);
          if (!before) throw new AppError('NOT_FOUND', 404, 'Variant not found');
          any = (await applyChange(tx, change, before, context)) || any;
        }
        return any;
      },
      { timeout: 15_000 },
    ),
  );
  if (changed) void revalidateStore(productTags(productId));
  return getProduct(productId);
}

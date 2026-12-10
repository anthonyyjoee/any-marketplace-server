import { randomUUID } from 'node:crypto';

import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import type { Transaction } from '@/lib/db';

import type { AdminProductSort } from './products.constants';
import type { ListProductsQuery } from './products.schemas';
import type { OptionValues, PoolChoice, ProductOption } from './products.variants';

/** A variant's stock lives in its pool, which other variants of the product may share. */
export const variantStock = { stockPool: { select: { stock: true } } } as const;

/** What a product is read with for the admin: images, variants, files and unused keys. */
export const productDetail = {
  images: { orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }] },
  variants: { orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }], include: variantStock },
  digitalAssets: { orderBy: { createdAt: 'asc' } },
  // Unused license keys: one is taken for each unit sold.
  _count: { select: { licenseKeys: { where: { orderItemId: null } } } },
} as const satisfies Prisma.ProductInclude;

const productListRow = {
  variants: { select: { price: true, isActive: true, stockPoolId: true, ...variantStock } },
  images: { select: { url: true }, orderBy: { sort: 'asc' }, take: 1 },
} as const satisfies Prisma.ProductInclude;

export type ProductDetail = Prisma.ProductGetPayload<{ include: typeof productDetail }>;
export type ProductListRow = Prisma.ProductGetPayload<{ include: typeof productListRow }>;

export function findProductById(id: string): Promise<ProductDetail | null> {
  return prisma.product.findUnique({ where: { id }, include: productDetail });
}

export type ProductFilters = Pick<ListProductsQuery, 'q' | 'status' | 'type' | 'categoryId'>;

const ORDER_BY: Record<AdminProductSort, Prisma.ProductOrderByWithRelationInput[]> = {
  'updatedAt:desc': [{ updatedAt: 'desc' }],
  'createdAt:desc': [{ createdAt: 'desc' }],
  'createdAt:asc': [{ createdAt: 'asc' }],
  'name:asc': [{ nameId: 'asc' }],
};

function whereFor({ q, status, type, categoryId }: ProductFilters): Prisma.ProductWhereInput {
  const contains = { contains: q, mode: 'insensitive' } as const;
  return {
    // Archived products only show when asked for.
    status: status ?? { not: 'archived' },
    ...(type && { type }),
    ...(categoryId && { categoryId }),
    ...(q && {
      OR: [{ nameId: contains }, { nameEn: contains }, { variants: { some: { sku: contains } } }],
    }),
  };
}

/** One page of products and the total, newest change first unless sorted otherwise. */
export async function findProductPage(
  filters: ProductFilters,
  sort: AdminProductSort,
  page: { skip: number; take: number },
): Promise<{ rows: ProductListRow[]; total: number }> {
  const where = whereFor(filters);
  // The id breaks ties, so pages never repeat or skip a product.
  const orderBy = [...ORDER_BY[sort], { id: 'asc' as const }];
  const [rows, total] = await prisma.$transaction([
    prisma.product.findMany({ where, orderBy, include: productListRow, ...page }),
    prisma.product.count({ where }),
  ]);
  return { rows, total };
}

/** Another product already using either slug (the one being edited is excluded). */
export function findProductWithSlug(
  slug: { id?: string; en?: string },
  excludeId?: string,
): Promise<{ slugId: string; slugEn: string } | null> {
  const or = [...(slug.id ? [{ slugId: slug.id }] : []), ...(slug.en ? [{ slugEn: slug.en }] : [])];
  if (or.length === 0) return Promise.resolve(null);
  return prisma.product.findFirst({
    where: { OR: or, ...(excludeId && { id: { not: excludeId } }) },
    select: { slugId: true, slugEn: true },
  });
}

/** Whether another variant has this SKU, ignoring case (`kopi-1` and `KOPI-1` are the same). */
export async function isSkuUsed(sku: string, excludeVariantId?: string): Promise<boolean> {
  const variant = await prisma.productVariant.findFirst({
    where: {
      sku: { equals: sku, mode: 'insensitive' },
      ...(excludeVariantId && { id: { not: excludeVariantId } }),
    },
    select: { id: true },
  });
  return variant !== null;
}

export async function categoryExists(id: string): Promise<boolean> {
  return (await prisma.category.count({ where: { id } })) > 0;
}

export type NewProduct = Omit<Prisma.ProductUncheckedCreateInput, 'variants' | 'stockPools'>;

/** Creates a product with its variants and their stock pools, all or nothing. */
export function insertProduct(data: NewProduct, variants: NewVariant[]): Promise<ProductDetail> {
  return prisma.$transaction(async (tx) => {
    const { id } = await tx.product.create({ data, select: { id: true } });
    await createVariants(tx, id, variants);
    return tx.product.findUniqueOrThrow({ where: { id }, include: productDetail });
  });
}

export function updateProductById(
  id: string,
  data: Prisma.ProductUncheckedUpdateInput,
): Promise<ProductDetail> {
  return prisma.product.update({ where: { id }, data, include: productDetail });
}

/** The SKUs among these that a variant already has, upper-cased (the check ignores case). */
export async function findUsedSkus(skus: string[]): Promise<Set<string>> {
  if (skus.length === 0) return new Set();
  const rows = await prisma.productVariant.findMany({
    where: { OR: skus.map((sku) => ({ sku: { equals: sku, mode: 'insensitive' as const } })) },
    select: { sku: true },
  });
  return new Set(rows.map(({ sku }) => sku.toUpperCase()));
}

export type NewVariant = Omit<
  Prisma.ProductVariantCreateManyInput,
  'productId' | 'optionValues' | 'stockPoolId'
> & {
  optionValues: OptionValues;
  /** Its pool's stock; the first of the variants sharing a pool sets it. */
  stock: number;
  /** Variants created together with the same key share one stock pool; without one, its own. */
  pool?: string;
};

/**
 * Creates the variants and the stock pools they name. `pools` maps keys to pools that already
 * exist; keys not in it get a new pool, added to it.
 */
async function createVariants(
  tx: Transaction,
  productId: string,
  variants: NewVariant[],
  pools = new Map<string, string>(),
): Promise<void> {
  const newPools: { id: string; productId: string; stock: number }[] = [];
  const rows = variants.map(({ pool, stock, ...variant }, index) => {
    const key = pool ?? `variant-${index}`;
    let stockPoolId = pools.get(key);
    if (stockPoolId === undefined) {
      stockPoolId = randomUUID();
      pools.set(key, stockPoolId);
      newPools.push({ id: stockPoolId, productId, stock });
    }
    return { ...variant, productId, stockPoolId };
  });
  if (newPools.length > 0) await tx.stockPool.createMany({ data: newPools });
  if (rows.length > 0) await tx.productVariant.createMany({ data: rows });
}

/** Deletes the product's stock pools that no variant draws from any more. */
async function deleteUnusedPools(tx: Transaction, productId: string): Promise<void> {
  await tx.stockPool.deleteMany({ where: { productId, variants: { none: {} } } });
}

export type OptionsChange = {
  options: ProductOption[];
  /** Variants that stay, with their new combination, place and stock pool key. */
  keep: { id: string; optionValues: OptionValues; sort: number; pool: string }[];
  create: NewVariant[];
  /** Variants whose combination is gone. */
  remove: string[];
  /** The pool each stock pool key draws from (see `planPools`). */
  pools: Map<string, PoolChoice>;
  /** Images linked to an option value that is gone; they are unlinked. */
  unlinkImages: string[];
};

/**
 * Sets up the pools of an options change and says which pool each key uses: kept pools get the
 * stock of those folded into them (read under lock, so a sale meanwhile isn't lost), which are
 * left empty; keys without one get a new, empty pool.
 */
async function applyPools(
  tx: Transaction,
  productId: string,
  plan: Map<string, PoolChoice>,
): Promise<Map<string, string>> {
  const merging = [...plan.values()].filter(({ keep, merge }) => keep !== null && merge.length > 0);
  const stocks = await lockPools(
    tx,
    merging.flatMap(({ keep, merge }) => [...(keep === null ? [] : [keep]), ...merge]),
  );
  const poolIds = new Map<string, string>();
  const newPools: { id: string; productId: string; stock: number }[] = [];
  for (const [key, { keep, merge }] of plan) {
    if (keep === null) {
      const id = randomUUID();
      newPools.push({ id, productId, stock: 0 });
      poolIds.set(key, id);
      continue;
    }
    poolIds.set(key, keep);
    if (merge.length === 0) continue;
    const stock = [keep, ...merge].reduce((sum, id) => sum + (stocks.get(id) ?? 0), 0);
    await tx.stockPool.update({ where: { id: keep }, data: { stock } });
    await tx.stockPool.updateMany({ where: { id: { in: merge } }, data: { stock: 0 } });
  }
  if (newPools.length > 0) await tx.stockPool.createMany({ data: newPools });
  return poolIds;
}

/**
 * Saves new options and their variants in one transaction. A removed variant is deleted unless an
 * order or a stock reservation refers to it (deleting would erase that history); those are
 * switched off and moved after the others instead.
 */
export function saveOptionsChange(
  productId: string,
  change: OptionsChange,
): Promise<ProductDetail> {
  return prisma.$transaction(
    async (tx) => {
      // Variants before pools, as everywhere else, so this can't deadlock with a save or a sale.
      await tx.$queryRaw`SELECT id FROM product_variants WHERE product_id = ${productId}::uuid
        ORDER BY id FOR UPDATE`;
      const unused = { orderItems: { none: {} }, stockReservations: { none: {} } };
      await tx.productVariant.deleteMany({ where: { id: { in: change.remove }, ...unused } });
      await tx.productVariant.updateMany({
        where: { id: { in: change.remove } },
        data: { isActive: false, sort: change.keep.length + change.create.length },
      });
      const poolIds = await applyPools(tx, productId, change.pools);
      // One connection runs the transaction, so the updates go one after another anyway.
      for (const { id, optionValues, sort, pool } of change.keep) {
        await tx.productVariant.update({
          where: { id },
          data: { optionValues, sort, stockPoolId: poolIds.get(pool) },
        });
      }
      await createVariants(tx, productId, change.create, poolIds);
      if (change.unlinkImages.length > 0) {
        await tx.productImage.updateMany({
          where: { id: { in: change.unlinkImages } },
          data: { optionKey: null, optionValue: null },
        });
      }
      await deleteUnusedPools(tx, productId);
      return tx.product.update({
        where: { id: productId },
        data: { options: change.options },
        include: productDetail,
      });
    },
    { timeout: 15_000 },
  );
}

/** Changes one of the product's variants and returns the product. */
export function updateVariantById(
  productId: string,
  variantId: string,
  data: Prisma.ProductVariantUncheckedUpdateWithoutProductInput,
): Promise<ProductDetail> {
  return prisma.product.update({
    where: { id: productId },
    data: { variants: { update: { where: { id: variantId }, data } } },
    include: productDetail,
  });
}

export type VariantPrices = { price: bigint; compareAtPrice: bigint | null };
export type LockedVariant = VariantPrices & { stock: number; stockPoolId: string };

/**
 * Reads the variants' prices and the stock of their pools, and locks those rows until the
 * transaction ends. Variants are locked first, then pools, each in id order, so two transactions
 * touching the same rows can't wait on each other forever.
 */
export async function lockVariants(
  tx: Transaction,
  ids: string[],
): Promise<Map<string, LockedVariant>> {
  const variants = await tx.$queryRaw<
    { id: string; price: bigint; compare_at_price: bigint | null; stock_pool_id: string }[]
  >`SELECT id, price, compare_at_price, stock_pool_id FROM product_variants
    WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
  const stocks = await lockPools(
    tx,
    variants.map((row) => row.stock_pool_id),
  );
  return new Map(
    variants.map((row) => [
      row.id,
      {
        price: row.price,
        compareAtPrice: row.compare_at_price,
        stock: stocks.get(row.stock_pool_id) ?? 0,
        stockPoolId: row.stock_pool_id,
      },
    ]),
  );
}

/** Reads the pools' stock and locks them, in id order, until the transaction ends. */
async function lockPools(tx: Transaction, ids: string[]): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const pools = await tx.$queryRaw<{ id: string; stock: number }[]>`
    SELECT id, stock FROM stock_pools WHERE id = ANY(${[...new Set(ids)]}::uuid[])
    ORDER BY id FOR UPDATE`;
  return new Map(pools.map((pool) => [pool.id, pool.stock]));
}

/** Reads one variant's prices and its pool's stock, locking both until the transaction ends. */
export async function lockVariant(tx: Transaction, id: string): Promise<LockedVariant | undefined> {
  return (await lockVariants(tx, [id])).get(id);
}

export async function updateVariantPrices(
  tx: Transaction,
  id: string,
  prices: VariantPrices,
): Promise<void> {
  await tx.productVariant.update({ where: { id }, data: prices });
}

/** Sets a stock pool's stock: every variant drawing from it has that many. */
export async function updatePoolStock(
  tx: Transaction,
  poolId: string,
  stock: number,
): Promise<void> {
  await tx.stockPool.update({ where: { id: poolId }, data: { stock } });
}

export async function updateVariantRow(
  tx: Transaction,
  id: string,
  data: Prisma.ProductVariantUncheckedUpdateInput,
): Promise<void> {
  await tx.productVariant.update({ where: { id }, data });
}

/** Which variant has each of these SKUs, ignoring case; keys are upper-cased. */
export async function findSkuOwners(skus: string[]): Promise<Map<string, string>> {
  if (skus.length === 0) return new Map();
  const rows = await prisma.productVariant.findMany({
    where: { OR: skus.map((sku) => ({ sku: { equals: sku, mode: 'insensitive' as const } })) },
    select: { id: true, sku: true },
  });
  return new Map(rows.map(({ id, sku }) => [sku.toUpperCase(), id]));
}

/** The status of each of these products that exists. */
export async function findProductStatuses(
  ids: string[],
): Promise<Map<string, ProductDetail['status']>> {
  const rows = await prisma.product.findMany({
    where: { id: { in: ids } },
    select: { id: true, status: true },
  });
  return new Map(rows.map((row) => [row.id, row.status]));
}

/** Archives these products, skipping any already archived; returns how many changed. */
export async function archiveProductsById(ids: string[]): Promise<number> {
  const { count } = await prisma.product.updateMany({
    where: { id: { in: ids }, status: { not: 'archived' } },
    data: { status: 'archived' },
  });
  return count;
}

import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import type { Transaction } from '@/lib/db';

import type { AdminProductSort } from './products.constants';
import type { ListProductsQuery } from './products.schemas';
import type { OptionValues, ProductOption } from './products.variants';

/** What a product is read with for the admin: images, variants, files and unused keys. */
export const productDetail = {
  images: { orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }] },
  variants: { orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }] },
  digitalAssets: { orderBy: { createdAt: 'asc' } },
  // Unused license keys: one is taken for each unit sold.
  _count: { select: { licenseKeys: { where: { orderItemId: null } } } },
} as const satisfies Prisma.ProductInclude;

const productListRow = {
  variants: { select: { price: true, stock: true, isActive: true } },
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

export function insertProduct(data: Prisma.ProductUncheckedCreateInput): Promise<ProductDetail> {
  return prisma.product.create({ data, include: productDetail });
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
  'productId' | 'optionValues'
> & {
  optionValues: OptionValues;
};

export type OptionsChange = {
  options: ProductOption[];
  keep: { id: string; optionValues: OptionValues; sort: number }[];
  create: NewVariant[];
  /** Variants whose combination is gone. */
  remove: string[];
};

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
      const unused = { orderItems: { none: {} }, stockReservations: { none: {} } };
      await tx.productVariant.deleteMany({ where: { id: { in: change.remove }, ...unused } });
      await tx.productVariant.updateMany({
        where: { id: { in: change.remove } },
        data: { isActive: false, sort: change.keep.length + change.create.length },
      });
      // One connection runs the transaction, so the updates go one after another anyway.
      for (const { id, optionValues, sort } of change.keep) {
        await tx.productVariant.update({ where: { id }, data: { optionValues, sort } });
      }
      await tx.productVariant.createMany({
        data: change.create.map((variant) => ({ ...variant, productId })),
      });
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
export type LockedVariant = VariantPrices & { stock: number };

/** Reads a variant's prices and stock and locks its row until the transaction ends. */
export async function lockVariant(tx: Transaction, id: string): Promise<LockedVariant | undefined> {
  const [row] = await tx.$queryRaw<
    { price: bigint; compare_at_price: bigint | null; stock: number }[]
  >`SELECT price, compare_at_price, stock FROM product_variants WHERE id = ${id}::uuid FOR UPDATE`;
  return row && { price: row.price, compareAtPrice: row.compare_at_price, stock: row.stock };
}

export async function updateVariantPrices(
  tx: Transaction,
  id: string,
  prices: VariantPrices,
): Promise<void> {
  await tx.productVariant.update({ where: { id }, data: prices });
}

export async function updateVariantStock(
  tx: Transaction,
  id: string,
  stock: number,
): Promise<void> {
  await tx.productVariant.update({ where: { id }, data: { stock } });
}

/**
 * Reads the variants' prices and stock and locks their rows until the transaction ends. Rows are
 * locked in id order, so two saves of overlapping variants can't wait on each other forever.
 */
export async function lockVariants(
  tx: Transaction,
  ids: string[],
): Promise<Map<string, LockedVariant>> {
  const rows = await tx.$queryRaw<
    { id: string; price: bigint; compare_at_price: bigint | null; stock: number }[]
  >`SELECT id, price, compare_at_price, stock FROM product_variants
    WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
  return new Map(
    rows.map((row) => [
      row.id,
      { price: row.price, compareAtPrice: row.compare_at_price, stock: row.stock },
    ]),
  );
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

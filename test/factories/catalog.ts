import { randomUUID } from 'node:crypto';

import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';

/** Every slug a factory makes starts with this, so tests can clean up without touching seed data. */
export const TEST_SLUG_PREFIX = 'test-';

/**
 * Deletes what the catalog factories created (variants and images go with their product) and the
 * audit records of those variants.
 */
export async function deleteTestCatalog(): Promise<void> {
  const variants = await prisma.productVariant.findMany({
    where: { product: { slugId: { startsWith: TEST_SLUG_PREFIX } } },
    select: { id: true },
  });
  await prisma.auditLog.deleteMany({
    where: { entity: 'product_variant', entityId: { in: variants.map(({ id }) => id) } },
  });
  await prisma.product.deleteMany({ where: { slugId: { startsWith: TEST_SLUG_PREFIX } } });
  await prisma.category.deleteMany({ where: { slugId: { startsWith: TEST_SLUG_PREFIX } } });
}

const withVariants = {
  variants: { include: { stockPool: true }, orderBy: { sort: 'asc' } },
} as const satisfies Prisma.ProductInclude;

type ProductWithVariants = Prisma.ProductGetPayload<{ include: typeof withVariants }>;

type VariantFields = Partial<
  Omit<Prisma.ProductVariantUncheckedCreateInput, 'productId' | 'stockPoolId'>
> & { stock?: number };

/** A product with one variant drawing from its own stock pool. */
function createWithVariant(
  data: Prisma.ProductUncheckedCreateInput,
  { stock = 0, ...variant }: VariantFields & { sku: string; price: bigint | number },
): Promise<ProductWithVariants> {
  return prisma.$transaction(async (tx) => {
    const { id } = await tx.product.create({ data, select: { id: true } });
    const pool = await tx.stockPool.create({ data: { productId: id, stock } });
    await tx.productVariant.create({ data: { ...variant, productId: id, stockPoolId: pool.id } });
    return tx.product.findUniqueOrThrow({ where: { id }, include: withVariants });
  });
}

function uniqueSuffix(): string {
  return randomUUID().slice(0, 8);
}

/**
 * Adds a variant to a product. It draws from a new pool holding `stock`, or from the pool
 * `stockPoolId` names.
 */
export async function addVariant(
  productId: string,
  {
    stock = 0,
    stockPoolId,
    ...variant
  }: VariantFields & { sku: string; price: bigint | number; stockPoolId?: string },
): Promise<ProductWithVariants['variants'][number]> {
  const poolId =
    stockPoolId ??
    (await prisma.stockPool.create({ data: { productId, stock }, select: { id: true } })).id;
  return prisma.productVariant.create({
    data: { ...variant, productId, stockPoolId: poolId },
    include: { stockPool: true },
  });
}

/** An active physical product with one 250 g variant at Rp 85.000, unless overridden. */
export async function createPhysicalProduct(
  overrides: Partial<Prisma.ProductUncheckedCreateInput> = {},
  variant: VariantFields = {},
): Promise<ProductWithVariants> {
  const suffix = uniqueSuffix();
  return createWithVariant(
    {
      type: 'physical',
      status: 'active',
      slugId: `${TEST_SLUG_PREFIX}kopi-${suffix}`,
      slugEn: `${TEST_SLUG_PREFIX}coffee-${suffix}`,
      nameId: 'Kopi Gayo',
      nameEn: 'Gayo Coffee',
      ...overrides,
    },
    { sku: `KOPI-${suffix}`, price: 85_000n, stock: 10, weightG: 250, ...variant },
  );
}

/** An active digital product delivered as a file, with one Rp 150.000 variant. */
export async function createDigitalProduct(
  overrides: Partial<Prisma.ProductUncheckedCreateInput> = {},
): Promise<ProductWithVariants> {
  const suffix = uniqueSuffix();
  return createWithVariant(
    {
      type: 'digital',
      digitalDelivery: 'file',
      status: 'active',
      slugId: `${TEST_SLUG_PREFIX}ebook-${suffix}`,
      slugEn: `${TEST_SLUG_PREFIX}ebook-en-${suffix}`,
      nameId: 'E-book Resep',
      nameEn: 'Recipe E-book',
      ...overrides,
    },
    { sku: `EBOOK-${suffix}`, price: 150_000n },
  );
}

/** A top-level category with unique test slugs, unless overridden. */
export async function createCategory(
  overrides: Partial<Prisma.CategoryUncheckedCreateInput> = {},
): Promise<Prisma.CategoryGetPayload<object>> {
  const suffix = uniqueSuffix();
  return prisma.category.create({
    data: {
      slugId: `${TEST_SLUG_PREFIX}kategori-${suffix}`,
      slugEn: `${TEST_SLUG_PREFIX}category-${suffix}`,
      nameId: 'Kopi',
      nameEn: 'Coffee',
      ...overrides,
    },
  });
}

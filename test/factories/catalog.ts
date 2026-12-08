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

type ProductWithVariants = Prisma.ProductGetPayload<{ include: { variants: true } }>;

function uniqueSuffix(): string {
  return randomUUID().slice(0, 8);
}

/** An active physical product with one 250 g variant at Rp 85.000, unless overridden. */
export async function createPhysicalProduct(
  overrides: Partial<Prisma.ProductUncheckedCreateInput> = {},
  variant: Partial<Prisma.ProductVariantUncheckedCreateWithoutProductInput> = {},
): Promise<ProductWithVariants> {
  const suffix = uniqueSuffix();
  return prisma.product.create({
    data: {
      type: 'physical',
      status: 'active',
      slugId: `${TEST_SLUG_PREFIX}kopi-${suffix}`,
      slugEn: `${TEST_SLUG_PREFIX}coffee-${suffix}`,
      nameId: 'Kopi Gayo',
      nameEn: 'Gayo Coffee',
      ...overrides,
      variants: {
        create: { sku: `KOPI-${suffix}`, price: 85_000n, stock: 10, weightG: 250, ...variant },
      },
    },
    include: { variants: true },
  });
}

/** An active digital product delivered as a file, with one Rp 150.000 variant. */
export async function createDigitalProduct(
  overrides: Partial<Prisma.ProductUncheckedCreateInput> = {},
): Promise<ProductWithVariants> {
  const suffix = uniqueSuffix();
  return prisma.product.create({
    data: {
      type: 'digital',
      digitalDelivery: 'file',
      status: 'active',
      slugId: `${TEST_SLUG_PREFIX}ebook-${suffix}`,
      slugEn: `${TEST_SLUG_PREFIX}ebook-en-${suffix}`,
      nameId: 'E-book Resep',
      nameEn: 'Recipe E-book',
      ...overrides,
      variants: { create: { sku: `EBOOK-${suffix}`, price: 150_000n, stock: 0 } },
    },
    include: { variants: true },
  });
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

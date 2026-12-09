import type { PrismaClient } from '@/generated/prisma/client';

import { seedDemoContent } from './demo-content';
import { demoCategories, demoProducts } from './demo-data';
import type { SeedProduct } from './demo-data';

/**
 * Upserts the demo catalog by slug and SKU, so running it again changes nothing, then adds the
 * landing page content if there is none.
 */
export async function seedDemo(prisma: PrismaClient): Promise<void> {
  const categoryIds = new Map<string, string>();
  for (const category of demoCategories) {
    const data = {
      slugId: category.slug.id,
      slugEn: category.slug.en,
      nameId: category.name.id,
      nameEn: category.name.en,
      sort: category.sort,
    };
    const row = await prisma.category.upsert({
      where: { slugId: category.slug.id },
      create: data,
      update: data,
    });
    categoryIds.set(category.slug.id, row.id);
  }

  for (const product of demoProducts) {
    await seedProduct(prisma, product, categoryIds.get(product.category) ?? null);
  }
  await seedDemoContent(prisma);
}

async function seedProduct(
  prisma: PrismaClient,
  product: SeedProduct,
  categoryId: string | null,
): Promise<void> {
  const data = {
    type: product.type,
    digitalDelivery: product.digitalDelivery ?? null,
    status: product.status,
    categoryId,
    slugId: product.slug.id,
    slugEn: product.slug.en,
    nameId: product.name.id,
    nameEn: product.name.en,
    descriptionId: product.description.id,
    descriptionEn: product.description.en,
    options: product.options,
  };
  const row = await prisma.product.upsert({
    where: { slugId: product.slug.id },
    create: data,
    update: data,
  });

  for (const [sort, variant] of product.variants.entries()) {
    const variantData = {
      productId: row.id,
      optionValues: variant.optionValues,
      price: variant.price,
      compareAtPrice: variant.compareAtPrice ?? null,
      weightG: variant.weightG ?? null,
      sort,
    };
    const existing = await prisma.productVariant.findUnique({
      where: { sku: variant.sku },
      select: { stockPoolId: true },
    });
    if (existing) {
      await prisma.productVariant.update({ where: { sku: variant.sku }, data: variantData });
      await prisma.stockPool.update({
        where: { id: existing.stockPoolId },
        data: { stock: variant.stock },
      });
    } else {
      const pool = await prisma.stockPool.create({
        data: { productId: row.id, stock: variant.stock },
      });
      await prisma.productVariant.create({
        data: { sku: variant.sku, ...variantData, stockPoolId: pool.id },
      });
    }
  }

  if (product.asset) {
    await prisma.digitalAsset.upsert({
      where: { storageKey: product.asset.storageKey },
      create: { productId: row.id, ...product.asset },
      update: { productId: row.id, ...product.asset },
    });
  }
}

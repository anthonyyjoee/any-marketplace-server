import { afterAll, describe, expect, it } from 'vitest';

import {
  createDigitalProduct,
  createPhysicalProduct,
  deleteTestCatalog,
  TEST_SLUG_PREFIX,
} from '@test/factories/catalog';

import { prisma } from './db';

afterAll(async () => {
  await deleteTestCatalog();
  await prisma.$disconnect();
});

describe('catalog constraints', () => {
  it('rejects stock below zero', async () => {
    const product = await createPhysicalProduct();
    const poolId = product.variants[0]?.stockPoolId;

    await expect(
      prisma.stockPool.update({
        where: { id: poolId },
        data: { stock: { decrement: 11 } },
      }),
    ).rejects.toThrow(/stock_pools_stock_check/);
  });

  it('keeps a stock pool while a variant draws from it, and drops both with the product', async () => {
    const product = await createPhysicalProduct();
    const poolId = product.variants[0]?.stockPoolId;

    await expect(prisma.stockPool.delete({ where: { id: poolId } })).rejects.toThrow(
      /product_variants_stock_pool_id_fkey/,
    );
    await prisma.product.delete({ where: { id: product.id } });
    expect(await prisma.stockPool.count({ where: { id: poolId } })).toBe(0);
  });

  it('requires a delivery method on digital products only', async () => {
    await expect(createDigitalProduct({ digitalDelivery: null })).rejects.toThrow(
      /products_digital_delivery_check/,
    );
    await expect(createPhysicalProduct({ digitalDelivery: 'file' })).rejects.toThrow(
      /products_digital_delivery_check/,
    );
  });

  it('allows at most 3 options', async () => {
    const options = ['a', 'b', 'c', 'd'].map((key) => ({
      key,
      name: { id: key, en: key },
      values: [],
    }));

    await expect(createPhysicalProduct({ options })).rejects.toThrow(/products_options_check/);
  });

  it('removes variants and images with their product', async () => {
    const product = await createPhysicalProduct({
      images: { create: { url: 'https://images.example.com/products/x/1' } },
    });

    await prisma.product.delete({ where: { id: product.id } });

    expect(await prisma.productVariant.count({ where: { productId: product.id } })).toBe(0);
    expect(await prisma.productImage.count({ where: { productId: product.id } })).toBe(0);
  });

  it('keeps products when their category is deleted', async () => {
    const category = await prisma.category.create({
      data: {
        slugId: `${TEST_SLUG_PREFIX}kopi`,
        slugEn: `${TEST_SLUG_PREFIX}coffee`,
        nameId: 'Kopi',
        nameEn: 'Coffee',
      },
    });
    const product = await createPhysicalProduct({ categoryId: category.id });

    await prisma.category.delete({ where: { id: category.id } });

    const kept = await prisma.product.findUnique({ where: { id: product.id } });
    expect(kept?.categoryId).toBeNull();
  });
});

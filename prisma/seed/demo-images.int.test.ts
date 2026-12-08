import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/db';
import { setStorage } from '@/providers/storage/storage';
import { createPhysicalProduct, deleteTestCatalog } from '@test/factories/catalog';
import { createFakeStorage } from '@test/fakes/storage';
import type { FakeStorage } from '@test/fakes/storage';

import { seedDemoImages } from './demo-images';
import type { ImageSeedProduct } from './demo-images';

let storage: FakeStorage;

beforeEach(() => {
  storage = createFakeStorage();
  setStorage(storage);
});

afterEach(async () => {
  setStorage(undefined);
  await deleteTestCatalog();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function seedProduct(): Promise<ImageSeedProduct> {
  const { id, slugId, nameId, nameEn } = await createPhysicalProduct();
  return { id, slugId, nameId, nameEn, categorySlug: 'kopi' };
}

describe('seedDemoImages', () => {
  it('uploads one image per product and links it with alt text in both languages', async () => {
    const product = await seedProduct();

    const added = await seedDemoImages(prisma, [product]);

    expect(added).toBe(1);
    const images = await prisma.productImage.findMany({ where: { productId: product.id } });
    expect(images).toHaveLength(1);
    expect(images[0]).toMatchObject({ altId: 'Kopi Gayo', altEn: 'Gayo Coffee', sort: 0 });
    expect(images[0]?.url).toMatch(/^https:\/\/images\.example\.test\/uploads\/[0-9a-f-]{36}$/);
    expect(storage.files.size).toBe(4);
  });

  it('uploads nothing when run again', async () => {
    const product = await seedProduct();
    await seedDemoImages(prisma, [product]);

    const added = await seedDemoImages(prisma, [product]);

    expect(added).toBe(0);
    expect(await prisma.productImage.count({ where: { productId: product.id } })).toBe(1);
    expect(storage.files.size).toBe(4);
  });
});

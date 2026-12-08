import { afterAll, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/db';

import { seedDemo } from './demo';
import { demoProducts } from './demo-data';

afterAll(async () => {
  await prisma.$disconnect();
});

describe('seedDemo', () => {
  it('can run twice without duplicating anything', async () => {
    await seedDemo(prisma);
    await seedDemo(prisma);

    const skus = demoProducts.flatMap((product) => product.variants.map((variant) => variant.sku));
    expect(await prisma.productVariant.count({ where: { sku: { in: skus } } })).toBe(skus.length);
    expect(
      await prisma.product.count({ where: { slugId: { in: demoProducts.map((p) => p.slug.id) } } }),
    ).toBe(demoProducts.length);
    expect(await prisma.pageContent.count({ where: { key: 'landing' } })).toBe(2);
  });
});

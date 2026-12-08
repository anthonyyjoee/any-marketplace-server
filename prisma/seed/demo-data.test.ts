import { describe, expect, it } from 'vitest';

import { landingContent } from '@/modules/content/content.schemas';

import { demoFeaturedSlugs, demoLanding } from './demo-content';
import { demoCategories, demoProducts } from './demo-data';

describe('demo data', () => {
  it.each(demoProducts.map((product) => [product.slug.id, product] as const))(
    '%s has one variant per combination of option values',
    (_slug, product) => {
      const combinations = product.options.reduce(
        (count, option) => count * option.values.length,
        1,
      );
      const keys = product.variants.map((variant) => JSON.stringify(variant.optionValues));

      expect(product.options.length).toBeLessThanOrEqual(3);
      expect(product.variants).toHaveLength(combinations);
      expect(new Set(keys).size).toBe(keys.length);
    },
  );

  it('uses option keys and values the product defines', () => {
    for (const product of demoProducts) {
      for (const variant of product.variants) {
        for (const [key, value] of Object.entries(variant.optionValues)) {
          const option = product.options.find((candidate) => candidate.key === key);
          expect(option?.values.map((item) => item.key)).toContain(value);
        }
      }
    }
  });

  it('gives physical variants a weight and digital products a delivery method', () => {
    for (const product of demoProducts) {
      if (product.type === 'physical') {
        expect(product.variants.every((variant) => (variant.weightG ?? 0) > 0)).toBe(true);
      } else {
        expect(product.digitalDelivery).toBeDefined();
      }
    }
  });

  it('puts every product in a seeded category', () => {
    const slugs = demoCategories.map((category) => category.slug.id);

    for (const product of demoProducts) expect(slugs).toContain(product.category);
  });

  it('has unique SKUs', () => {
    const skus = demoProducts.flatMap((product) => product.variants.map((variant) => variant.sku));

    expect(new Set(skus).size).toBe(skus.length);
  });

  it('has landing page content the content API accepts, featuring active products', () => {
    for (const locale of ['id', 'en'] as const) {
      const content = { ...demoLanding[locale], featuredProductIds: [] };
      expect(landingContent.safeParse(content).error).toBeUndefined();
    }
    const active = demoProducts.filter((product) => product.status === 'active');
    expect(active.map((product) => product.slug.id)).toEqual(
      expect.arrayContaining(demoFeaturedSlugs),
    );
  });
});

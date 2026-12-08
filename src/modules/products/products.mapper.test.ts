import { describe, expect, it } from 'vitest';

import { buildImage, buildProduct, buildVariant } from '@test/factories/products';

import { toAdminProduct, toAdminProductListItem } from './products.mapper';

describe('toAdminProduct', () => {
  it('groups both languages and turns money into numbers', () => {
    const product = buildProduct({
      seoTitleId: 'Kopi Gayo Asli',
      images: [buildImage()],
      variants: [buildVariant({ compareAtPrice: 95_000n })],
    });

    const response = toAdminProduct(product);

    expect(response).toMatchObject({
      name: { id: 'Kopi Gayo', en: 'Gayo Coffee' },
      slug: { id: 'kopi-gayo', en: 'gayo-coffee' },
      seo: { title: { id: 'Kopi Gayo Asli', en: null }, description: { id: null, en: null } },
    });
    expect(response.variants[0]).toMatchObject({ price: 85_000, compareAtPrice: 95_000 });
    expect(response.images).toEqual([
      {
        id: '3c2b1a09-8f7e-4d6c-9b5a-4e3d2c1b0a9f',
        url: 'https://images.example.test/uploads/7c9e6679-7425-40de-944b-e07fc1f90ae7',
        alt: { id: 'Biji kopi Gayo', en: 'Gayo coffee beans' },
        sort: 0,
      },
    ]);
  });
});

describe('toAdminProductListItem', () => {
  it('sums stock and spans prices over active variants only', () => {
    const product = {
      ...buildProduct(),
      images: [{ url: 'https://images.example.test/uploads/a' }],
      variants: [
        { price: 50_000n, stock: 3, isActive: true },
        { price: 90_000n, stock: 4, isActive: true },
        { price: 10_000n, stock: 99, isActive: false },
      ],
    };

    expect(toAdminProductListItem(product)).toMatchObject({
      imageUrl: 'https://images.example.test/uploads/a',
      priceMin: 50_000,
      priceMax: 90_000,
      totalStock: 7,
      variantCount: 3,
    });
  });

  it('shows zeros and no image when nothing is active', () => {
    const product = {
      ...buildProduct(),
      images: [],
      variants: [{ price: 10_000n, stock: 5, isActive: false }],
    };

    expect(toAdminProductListItem(product)).toMatchObject({
      imageUrl: null,
      priceMin: 0,
      priceMax: 0,
      totalStock: 0,
    });
  });
});

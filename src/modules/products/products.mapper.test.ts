import { describe, expect, it } from 'vitest';

import { buildImage, buildProduct, buildVariant } from '@test/factories/products';

import { toAdminProduct, toAdminProductListItem, toKeyPool } from './products.mapper';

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
        option: null,
        sort: 0,
      },
    ]);
  });

  it('gives an image linked to an option value that value', () => {
    const image = buildImage({ optionKey: 'roast', optionValue: 'dark' });

    const response = toAdminProduct(buildProduct({ images: [image] }));

    expect(response.images[0]?.option).toEqual({ key: 'roast', value: 'dark' });
  });
});

describe('toAdminProduct options and stock pools', () => {
  it('says whether each option splits stock, and which pool each variant draws from', () => {
    const label = { id: 'x', en: 'x' };
    const product = buildProduct({
      options: [
        { key: 'size', name: label, values: [] },
        { key: 'grind', name: label, values: [], splitsStock: false },
      ],
      variants: [buildVariant({ stockPoolId: 'pool', stock: 7 })],
    });

    const response = toAdminProduct(product);

    expect(response.options.map(({ key, splitsStock }) => [key, splitsStock])).toEqual([
      ['size', true],
      ['grind', false],
    ]);
    expect(response.variants[0]).toMatchObject({ stock: 7, stockPoolId: 'pool' });
  });
});

describe('toAdminProduct for digital products', () => {
  it('lists the files of a file product, with no key pool', () => {
    const product = buildProduct({
      type: 'digital',
      digitalDelivery: 'file',
      digitalAssets: [
        {
          id: '6e5d4c3b-2a19-4807-b6f5-e4d3c2b1a090',
          productId: '5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d',
          storageKey: 'files/5f0c1f9e-8f2a-4c3b-9d4e-6a7b8c9d0e1f',
          filename: 'Resep.pdf',
          sizeBytes: 2048n,
          createdAt: new Date('2026-12-04T03:15:00.000Z'),
        },
      ],
    });

    const response = toAdminProduct(product);

    expect(response.digitalFiles).toEqual([
      {
        id: '6e5d4c3b-2a19-4807-b6f5-e4d3c2b1a090',
        filename: 'Resep.pdf',
        sizeBytes: 2048,
        createdAt: '2026-12-04T03:15:00.000Z',
      },
    ]);
    expect(response.licenseKeys).toBeNull();
  });

  it('counts the unused keys of a license-key product', () => {
    const product = buildProduct({
      type: 'digital',
      digitalDelivery: 'license_key',
      _count: { licenseKeys: 3 },
    });

    expect(toAdminProduct(product).licenseKeys).toEqual({ available: 3, low: true });
  });
});

describe('toKeyPool', () => {
  it('warns below ten unused keys', () => {
    expect(toKeyPool(9).low).toBe(true);
    expect(toKeyPool(10).low).toBe(false);
  });
});

describe('toAdminProductListItem', () => {
  it('sums stock and spans prices over active variants only', () => {
    const product = {
      ...buildProduct(),
      images: [{ url: 'https://images.example.test/uploads/a' }],
      variants: [
        { price: 50_000n, isActive: true, stockPoolId: 'a', stockPool: { stock: 3 } },
        { price: 90_000n, isActive: true, stockPoolId: 'b', stockPool: { stock: 4 } },
        { price: 10_000n, isActive: false, stockPoolId: 'c', stockPool: { stock: 99 } },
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

  it('counts a stock pool once, however many variants share it', () => {
    const product = {
      ...buildProduct(),
      images: [],
      variants: [
        { price: 50_000n, isActive: true, stockPoolId: 'a', stockPool: { stock: 3 } },
        { price: 52_000n, isActive: true, stockPoolId: 'a', stockPool: { stock: 3 } },
        { price: 90_000n, isActive: true, stockPoolId: 'b', stockPool: { stock: 4 } },
      ],
    };

    expect(toAdminProductListItem(product).totalStock).toBe(7);
  });

  it('shows zeros and no image when nothing is active', () => {
    const product = {
      ...buildProduct(),
      images: [],
      variants: [{ price: 10_000n, isActive: false, stockPoolId: 'a', stockPool: { stock: 5 } }],
    };

    expect(toAdminProductListItem(product)).toMatchObject({
      imageUrl: null,
      priceMin: 0,
      priceMax: 0,
      totalStock: 0,
    });
  });
});

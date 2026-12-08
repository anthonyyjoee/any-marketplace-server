import { describe, expect, it } from 'vitest';

import { buildProduct } from '@test/factories/products';

import { canBuy, toPublicProductListItem } from './products.public.mapper';
import type { StoreListRow } from './products.public.repository';

function row(overrides: Partial<StoreListRow> = {}): StoreListRow {
  return {
    ...buildProduct(),
    images: [{ url: 'https://images.example.test/uploads/a', altId: '', altEn: 'Beans' }],
    variants: [
      { price: 50_000n, compareAtPrice: 60_000n, stock: 0 },
      { price: 90_000n, compareAtPrice: null, stock: 4 },
    ],
    _count: { licenseKeys: 0 },
    ...overrides,
  };
}

describe('toPublicProductListItem', () => {
  it('resolves one language and spans the prices of the variants on sale', () => {
    expect(toPublicProductListItem(row(), 'en')).toEqual({
      id: '5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d',
      type: 'physical',
      slug: 'gayo-coffee',
      name: 'Gayo Coffee',
      categoryId: null,
      image: { url: 'https://images.example.test/uploads/a', alt: 'Beans' },
      price: 50_000,
      priceMax: 90_000,
      compareAtPrice: 60_000,
      soldOut: false,
    });
  });

  it('falls back to the name for empty alt text, and handles no image', () => {
    expect(toPublicProductListItem(row(), 'id')).toMatchObject({
      slug: 'kopi-gayo',
      image: { alt: 'Kopi Gayo' },
    });
    expect(toPublicProductListItem(row({ images: [] }), 'id').image).toBeNull();
  });

  it('is sold out when no variant on sale has stock', () => {
    const empty = row({ variants: [{ price: 50_000n, compareAtPrice: null, stock: 0 }] });

    expect(toPublicProductListItem(empty, 'id')).toMatchObject({
      soldOut: true,
      compareAtPrice: null,
    });
  });

  it('shows zero prices for a row that lost its variants meanwhile', () => {
    expect(toPublicProductListItem(row({ variants: [] }), 'id')).toMatchObject({
      price: 0,
      priceMax: 0,
      soldOut: true,
    });
  });
});

describe('canBuy', () => {
  const variant = { stock: 0 };

  it('needs stock for physical products', () => {
    expect(canBuy(row(), variant)).toBe(false);
    expect(canBuy(row(), { stock: 1 })).toBe(true);
  });

  it('needs an unused key for license-key products and nothing for files', () => {
    const keys = row({ type: 'digital', digitalDelivery: 'license_key' });

    expect(canBuy(keys, variant)).toBe(false);
    expect(canBuy({ ...keys, _count: { licenseKeys: 1 } }, variant)).toBe(true);
    expect(canBuy(row({ type: 'digital', digitalDelivery: 'file' }), variant)).toBe(true);
  });
});

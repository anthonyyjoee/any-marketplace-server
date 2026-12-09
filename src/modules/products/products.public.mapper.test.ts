import { describe, expect, it } from 'vitest';

import { buildProduct } from '@test/factories/products';

import { canBuy, toPublicProduct, toPublicProductListItem } from './products.public.mapper';
import type { StoreListRow, StoreProductRow } from './products.public.repository';

function row(overrides: Partial<StoreListRow> = {}): StoreListRow {
  return {
    ...buildProduct(),
    images: [{ url: 'https://images.example.test/uploads/a', altId: '', altEn: 'Beans' }],
    variants: [
      { price: 50_000n, compareAtPrice: 60_000n, stockPool: { stock: 0 } },
      { price: 90_000n, compareAtPrice: null, stockPool: { stock: 4 } },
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
    const empty = row({
      variants: [{ price: 50_000n, compareAtPrice: null, stockPool: { stock: 0 } }],
    });

    expect(toPublicProductListItem(empty, 'id')).toMatchObject({
      soldOut: true,
      compareAtPrice: null,
    });
  });

  it('takes the compare-at price of the cheapest variant, whatever their order', () => {
    const variants = [
      { price: 90_000n, compareAtPrice: null, stockPool: { stock: 4 } },
      { price: 50_000n, compareAtPrice: 60_000n, stockPool: { stock: 0 } },
    ];

    expect(toPublicProductListItem(row({ variants }), 'id')).toMatchObject({
      price: 50_000,
      compareAtPrice: 60_000,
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

const SIZE = {
  key: 'size',
  name: { id: 'Ukuran', en: 'Size' },
  values: [
    { key: '250g', label: { id: '250 g', en: '250 g' } },
    { key: '1kg', label: { id: '1 kg', en: '1 kg' } },
  ],
};
const GRIND = {
  key: 'grind',
  name: { id: 'Gilingan', en: 'Grind' },
  values: [
    { key: 'whole', label: { id: 'Biji utuh', en: 'Whole beans' } },
    { key: 'ground', label: { id: 'Bubuk', en: 'Ground' } },
  ],
};

/** A product page row: only whole beans are on sale, and the cheaper size is out of stock. */
function page(overrides: Partial<StoreProductRow> = {}): StoreProductRow {
  return {
    ...buildProduct({
      descriptionId: 'Kopi dari Gayo.',
      descriptionEn: 'Coffee from Gayo.',
      seoTitleEn: 'Gayo Coffee Beans',
      options: [SIZE, GRIND],
    }),
    images: [
      {
        url: 'https://images.example.test/uploads/a',
        altId: 'Biji kopi',
        altEn: '',
        optionKey: null,
        optionValue: null,
      },
      {
        url: 'https://images.example.test/uploads/b',
        altId: '',
        altEn: 'A cup',
        optionKey: 'size',
        optionValue: '1kg',
      },
    ],
    variants: [
      {
        id: 'big',
        optionValues: { size: '1kg', grind: 'whole' },
        price: 200_000n,
        compareAtPrice: null,
        stockPool: { stock: 5 },
      },
      {
        id: 'small',
        optionValues: { size: '250g', grind: 'whole' },
        price: 60_000n,
        compareAtPrice: 70_000n,
        stockPool: { stock: 0 },
      },
    ],
    _count: { licenseKeys: 0 },
    ...overrides,
  };
}

describe('toPublicProduct', () => {
  it('resolves one language and keeps the option values some variant on sale has', () => {
    expect(toPublicProduct(page(), 'en')).toEqual({
      id: '5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d',
      type: 'physical',
      digitalDelivery: null,
      categoryId: null,
      slug: 'gayo-coffee',
      slugs: { id: 'kopi-gayo', en: 'gayo-coffee' },
      name: 'Gayo Coffee',
      description: 'Coffee from Gayo.',
      seo: { title: 'Gayo Coffee Beans', description: null },
      images: [
        { url: 'https://images.example.test/uploads/a', alt: 'Gayo Coffee', option: null },
        {
          url: 'https://images.example.test/uploads/b',
          alt: 'A cup',
          option: { key: 'size', value: '1kg' },
        },
      ],
      options: [
        {
          key: 'size',
          name: 'Size',
          values: [
            { key: '250g', label: '250 g' },
            { key: '1kg', label: '1 kg' },
          ],
        },
        { key: 'grind', name: 'Grind', values: [{ key: 'whole', label: 'Whole beans' }] },
      ],
      variants: [
        {
          id: 'big',
          optionValues: { size: '1kg', grind: 'whole' },
          price: 200_000,
          compareAtPrice: null,
          soldOut: false,
        },
        {
          id: 'small',
          optionValues: { size: '250g', grind: 'whole' },
          price: 60_000,
          compareAtPrice: 70_000,
          soldOut: true,
        },
      ],
      price: 60_000,
      priceMax: 200_000,
      compareAtPrice: 70_000,
      soldOut: false,
    });
  });

  it('uses the Indonesian text, falling back to the name for empty alt text', () => {
    expect(toPublicProduct(page(), 'id')).toMatchObject({
      slug: 'kopi-gayo',
      name: 'Kopi Gayo',
      description: 'Kopi dari Gayo.',
      seo: { title: null, description: null },
      images: [{ alt: 'Biji kopi' }, { alt: 'Kopi Gayo' }],
      options: [{ name: 'Ukuran' }, { name: 'Gilingan', values: [{ label: 'Biji utuh' }] }],
    });
  });

  it('is sold out when a license-key product has no unused key', () => {
    const keys = page({
      type: 'digital',
      digitalDelivery: 'license_key',
      options: [],
      variants: [
        {
          id: 'key',
          optionValues: {},
          price: 99_000n,
          compareAtPrice: null,
          stockPool: { stock: 0 },
        },
      ],
    });

    expect(toPublicProduct(keys, 'en')).toMatchObject({
      digitalDelivery: 'license_key',
      options: [],
      variants: [{ soldOut: true }],
      soldOut: true,
    });
  });
});

describe('canBuy', () => {
  const variant = { stockPool: { stock: 0 } };

  it('needs stock for physical products', () => {
    expect(canBuy(row(), variant)).toBe(false);
    expect(canBuy(row(), { stockPool: { stock: 1 } })).toBe(true);
  });

  it('needs an unused key for license-key products and nothing for files', () => {
    const keys = row({ type: 'digital', digitalDelivery: 'license_key' });

    expect(canBuy(keys, variant)).toBe(false);
    expect(canBuy({ ...keys, _count: { licenseKeys: 1 } }, variant)).toBe(true);
    expect(canBuy(row({ type: 'digital', digitalDelivery: 'file' }), variant)).toBe(true);
  });
});

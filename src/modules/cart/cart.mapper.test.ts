import { describe, expect, it } from 'vitest';

import { lineIssue, maxQuantity, toCartResponse } from './cart.mapper';
import type { CartLineRow, CartWithLines } from './cart.repository';

type Variant = CartLineRow['variant'];
type Product = Variant['product'];

const NOW = new Date('2026-12-09T03:00:00.000Z');

/** A cart line's variant; `stock` is its own pool's. */
function variant(
  { stock = 10, ...overrides }: Partial<Variant> & { stock?: number } = {},
  product: Partial<Product> = {},
): Variant {
  const id = overrides.id ?? '00000000-0000-4000-8000-000000000011';
  return {
    id,
    sku: 'KOPI-250',
    optionValues: { size: '250g' },
    price: 85_000n,
    compareAtPrice: 100_000n,
    stockPool: { id, stock },
    weightG: 250,
    isActive: true,
    product: {
      id: '00000000-0000-4000-8000-000000000001',
      type: 'physical',
      status: 'active',
      digitalDelivery: null,
      slugId: 'kopi-gayo',
      slugEn: 'gayo-coffee',
      nameId: 'Kopi Gayo',
      nameEn: 'Gayo Coffee',
      options: [
        {
          key: 'size',
          name: { id: 'Ukuran', en: 'Size' },
          values: [{ key: '250g', label: { id: '250 g', en: '250 g' } }],
        },
      ],
      images: [{ url: 'https://images.test/uploads/a', altId: '', altEn: 'Bag of coffee' }],
      _count: { licenseKeys: 0 },
      ...product,
    },
    ...overrides,
  };
}

function cart(...lines: [Variant, number][]): CartWithLines {
  return {
    id: '00000000-0000-4000-8000-000000000100',
    userId: null,
    guestTokenHash: 'hash',
    createdAt: NOW,
    updatedAt: NOW,
    items: lines.map(([line, quantity], index) => ({
      id: `00000000-0000-4000-8000-00000000020${index}`,
      cartId: '00000000-0000-4000-8000-000000000100',
      variantId: line.id,
      quantity,
      createdAt: NOW,
      updatedAt: NOW,
      variant: line,
    })),
  };
}

describe('lines that share a stock pool', () => {
  const shared = { id: 'pool', stock: 5 };
  const whole = variant({ id: '00000000-0000-4000-8000-000000000021', sku: 'WHOLE' });
  const ground = variant({ id: '00000000-0000-4000-8000-000000000022', sku: 'GROUND' });
  const withPool = (line: Variant, stock = shared.stock) => ({
    ...line,
    stockPool: { ...shared, stock },
  });

  it('lets each line hold what the pool has less what the others take', () => {
    const response = toCartResponse(cart([withPool(whole), 2], [withPool(ground), 1]), 'id');

    expect(response.items.map(({ maxQuantity, issue }) => [maxQuantity, issue])).toEqual([
      [4, null],
      [3, null],
    ]);
    expect(response.canCheckout).toBe(true);
  });

  it('marks every line over it when together they want more than the pool has', () => {
    const response = toCartResponse(cart([withPool(whole), 4], [withPool(ground), 3]), 'id');

    expect(response.items.map(({ issue }) => issue)).toEqual(['exceedsStock', 'exceedsStock']);
    expect(response.canCheckout).toBe(false);
  });

  it('calls a line sold out only when the pool itself is empty', () => {
    expect(lineIssue(withPool(whole), 1, 5)).toBe('exceedsStock');
    expect(lineIssue(withPool(whole, 0), 1)).toBe('soldOut');
    expect(maxQuantity(withPool(whole), 5)).toBe(0);
  });
});

describe('cart lines', () => {
  it('holds as many as are in stock, unused keys, or the line limit for a file', () => {
    expect(maxQuantity(variant({ stock: 3 }))).toBe(3);
    expect(maxQuantity(variant({ stock: 500 }))).toBe(99);
    const keys = {
      type: 'digital',
      digitalDelivery: 'license_key',
      _count: { licenseKeys: 2 },
    } as const;
    expect(maxQuantity(variant({ stock: 0 }, keys))).toBe(2);
    expect(maxQuantity(variant({ stock: 0 }, { type: 'digital', digitalDelivery: 'file' }))).toBe(
      99,
    );
    expect(maxQuantity(variant({ isActive: false }))).toBe(0);
    expect(maxQuantity(variant({}, { status: 'archived' }))).toBe(0);
  });

  it('says why a line can’t be bought as it is', () => {
    expect(lineIssue(variant(), 2)).toBeNull();
    expect(lineIssue(variant({ stock: 1 }), 2)).toBe('exceedsStock');
    expect(lineIssue(variant({ stock: 0 }), 1)).toBe('soldOut');
    expect(lineIssue(variant({}, { status: 'draft' }), 1)).toBe('unavailable');
  });
});

describe('toCartResponse', () => {
  it('is empty without a cart', () => {
    expect(toCartResponse(null, 'id')).toMatchObject({
      items: [],
      subtotal: 0,
      canCheckout: false,
    });
  });

  it('shows each line in one language and totals only what can be bought', () => {
    const coffee = variant();
    const soldOut = variant(
      { id: '00000000-0000-4000-8000-000000000012', sku: 'KOPI-1KG', stock: 0, price: 300_000n },
      { options: [] },
    );
    const ebook = variant(
      {
        id: '00000000-0000-4000-8000-000000000013',
        sku: 'EBOOK',
        stock: 0,
        weightG: null,
        price: 50_000n,
      },
      { type: 'digital', digitalDelivery: 'file', options: [], images: [] },
    );

    const response = toCartResponse(cart([coffee, 2], [soldOut, 1], [ebook, 1]), 'en');

    expect(response.items[0]).toMatchObject({
      name: 'Gayo Coffee',
      slug: 'gayo-coffee',
      options: [{ name: 'Size', value: '250 g' }],
      image: { url: 'https://images.test/uploads/a', alt: 'Bag of coffee' },
      price: 85_000,
      compareAtPrice: 100_000,
      lineTotal: 170_000,
      maxQuantity: 10,
      issue: null,
    });
    expect(response.items[1]?.issue).toBe('soldOut');
    expect(response.items[2]).toMatchObject({ type: 'digital', image: null, weightG: null });
    expect(response).toMatchObject({
      itemCount: 4,
      subtotal: 220_000,
      weightG: 500,
      hasPhysical: true,
      canCheckout: false,
    });
  });
});

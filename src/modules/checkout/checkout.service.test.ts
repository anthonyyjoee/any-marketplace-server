import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CheckoutShipping } from './checkout.schemas';
import { placeOrder } from './checkout.service';
import type { PlaceOrderInput } from './checkout.service';

const cart = vi.hoisted(() => ({ readCartForCheckout: vi.fn() }));
const orders = vi.hoisted(() => ({ createOrder: vi.fn() }));
const stock = vi.hoisted(() => ({ takeStock: vi.fn() }));
const shipping = vi.hoisted(() => ({ quoteShipping: vi.fn() }));
const db = vi.hoisted(() => ({
  prisma: { $transaction: vi.fn((work: (tx: object) => unknown) => work({ tx: true })) },
}));

vi.mock('@/modules/cart/cart.service', () => cart);
vi.mock('@/modules/orders/orders.service', () => orders);
vi.mock('@/modules/products/products.stock.service', () => stock);
vi.mock('@/modules/shipping/shipping.service', () => shipping);
vi.mock('@/lib/db', () => db);

const physicalRow = {
  quantity: 2,
  variant: {
    id: 'variant-1',
    sku: 'KOPI-250',
    price: 55_000n,
    weightG: 250,
    optionValues: { size: '250g' },
    stockPool: { id: 'pool-1', stock: 9 },
    product: {
      id: 'product-1',
      type: 'physical',
      nameId: 'Kopi Gayo',
      nameEn: 'Gayo Coffee',
      options: [
        {
          key: 'size',
          name: { id: 'Ukuran', en: 'Size' },
          values: [{ key: '250g', label: { id: '250 g', en: '250 g' } }],
        },
      ],
    },
  },
};

function cartOf(overrides: Record<string, unknown> = {}) {
  return {
    rows: [physicalRow],
    cart: {
      items: [{ id: 'line-1', issue: null }],
      weightG: 500,
      hasPhysical: true,
      canCheckout: true,
      ...overrides,
    },
  };
}

const shippingInput: CheckoutShipping = {
  recipient: 'Budi',
  phone: '+6281234567890',
  line: 'Jl. Senopati 10',
  destination: {
    id: 17544,
    province: 'DKI JAKARTA',
    city: 'JAKARTA SELATAN',
    district: 'KEBAYORAN BARU',
    subdistrict: 'SELONG',
    postalCode: '12110',
  },
  courier: 'jne',
  service: 'REG',
};

const input: PlaceOrderInput = {
  owner: { userId: 'user-1' },
  userId: 'user-1',
  idempotencyKey: null,
  locale: 'id',
  contact: { email: 'budi@example.com', name: 'Budi', phone: '+6281234567890' },
  shipping: shippingInput,
};

beforeEach(() => {
  vi.clearAllMocks();
  cart.readCartForCheckout.mockResolvedValue(cartOf());
  shipping.quoteShipping.mockResolvedValue(18_000n);
  orders.createOrder.mockResolvedValue({ id: 'order-1', number: 'INV-20261210-0001' });
});

describe('placeOrder', () => {
  it('saves the order with snapshots and today’s shipping price, then takes the stock', async () => {
    const placed = await placeOrder(input);

    expect(shipping.quoteShipping).toHaveBeenCalledWith(
      { destination: shippingInput.destination, weightG: 500 },
      { courier: 'jne', service: 'REG' },
    );
    const [, draft] = orders.createOrder.mock.calls[0] as [unknown, Record<string, unknown>];
    expect(draft).toMatchObject({
      userId: 'user-1',
      locale: 'id',
      lines: [
        {
          variantId: 'variant-1',
          name: { id: 'Kopi Gayo', en: 'Gayo Coffee' },
          options: [{ name: { id: 'Ukuran', en: 'Size' }, value: { id: '250 g', en: '250 g' } }],
          price: 55_000n,
          weightG: 250,
          quantity: 2,
        },
      ],
      shipping: {
        address: { recipient: 'Budi', subdistrict: 'SELONG', rajaongkirDestinationId: 17544 },
        courier: 'jne',
        service: 'REG',
        cost: 18_000n,
      },
    });
    expect(stock.takeStock).toHaveBeenCalledWith(
      { tx: true },
      [{ variantId: 'variant-1', poolId: 'pool-1', quantity: 2 }],
      { actorId: 'user-1', orderNumber: 'INV-20261210-0001' },
    );
    expect(placed).toMatchObject({ number: 'INV-20261210-0001', lines: [{ sku: 'KOPI-250' }] });
  });

  it('throws CART_EMPTY for an empty cart', async () => {
    cart.readCartForCheckout.mockResolvedValue(cartOf({ items: [], canCheckout: false }));

    await expect(placeOrder(input)).rejects.toMatchObject({ code: 'CART_EMPTY', status: 409 });
  });

  it('throws CART_NOT_READY listing the lines that cannot be bought', async () => {
    cart.readCartForCheckout.mockResolvedValue(
      cartOf({ items: [{ id: 'line-1', issue: 'soldOut' }], canCheckout: false }),
    );

    await expect(placeOrder(input)).rejects.toMatchObject({
      code: 'CART_NOT_READY',
      details: { lines: [{ id: 'line-1', issue: 'soldOut' }] },
    });
  });

  it('requires shipping for a physical item', async () => {
    await expect(placeOrder({ ...input, shipping: null })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ path: 'body.shipping', message: 'Required when the cart has a physical item' }],
    });
  });

  it('throws SHIPPING_RATE_CHANGED when the picked service is no longer offered', async () => {
    shipping.quoteShipping.mockResolvedValue(null);

    await expect(placeOrder(input)).rejects.toMatchObject({ code: 'SHIPPING_RATE_CHANGED' });
    expect(orders.createOrder).not.toHaveBeenCalled();
  });

  it('ships nothing for a digital-only cart, whatever shipping says', async () => {
    const digitalRow = {
      ...physicalRow,
      variant: {
        ...physicalRow.variant,
        product: { ...physicalRow.variant.product, type: 'digital' },
      },
    };
    cart.readCartForCheckout.mockResolvedValue({
      rows: [digitalRow],
      cart: {
        items: [{ id: 'line-1', issue: null }],
        weightG: 0,
        hasPhysical: false,
        canCheckout: true,
      },
    });

    await placeOrder(input);

    expect(shipping.quoteShipping).not.toHaveBeenCalled();
    expect(orders.createOrder.mock.calls[0]?.[1]).toMatchObject({
      shipping: null,
      lines: [{ weightG: null }],
    });
    expect(stock.takeStock).toHaveBeenCalledWith({ tx: true }, [], expect.anything());
  });

  it('throws CART_CHANGED when the cart changed after shipping was priced', async () => {
    cart.readCartForCheckout
      .mockResolvedValueOnce(cartOf())
      .mockResolvedValueOnce(cartOf({ weightG: 750 }));

    await expect(placeOrder(input)).rejects.toMatchObject({ code: 'CART_CHANGED' });
    expect(orders.createOrder).not.toHaveBeenCalled();
  });
});

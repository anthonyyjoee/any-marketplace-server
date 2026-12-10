import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { orderStatusToken, readOrderStatusToken } from '@/modules/orders/orders.status-token';
import { createFakePayment } from '@/providers/payment/fake/fake.payment';
import type { FakePayment } from '@/providers/payment/fake/fake.payment';
import { setPayments } from '@/providers/payment/payment';
import { PaymentProviderError } from '@/providers/payment/payment.provider';

import type { CheckoutInput } from './checkout.payment.service';
import { storeReturnUrl, submitCheckout } from './checkout.payment.service';

const token = orderStatusToken('INV-20261210-0007');

const checkout = vi.hoisted(() => ({ placeOrder: vi.fn() }));
const orders = vi.hoisted(() => ({ findOrderForIdempotencyKey: vi.fn(), recordPayment: vi.fn() }));
const cancel = vi.hoisted(() => ({ cancelUnpaidOrder: vi.fn() }));
const cart = vi.hoisted(() => ({ emptyCart: vi.fn() }));
const emails = vi.hoisted(() => ({ queueOrderEmail: vi.fn() }));

vi.mock('./checkout.service', () => checkout);
vi.mock('@/modules/orders/orders.service', () => orders);
vi.mock('@/modules/orders/orders.cancel.service', () => cancel);
vi.mock('@/modules/cart/cart.service', () => cart);
vi.mock('@/modules/emails/emails.service', () => emails);

const input: CheckoutInput = {
  owner: { guestTokenHash: 'hash' },
  userId: null,
  locale: 'en',
  contact: { email: 'Budi@Example.com', name: 'Budi', phone: '+6281234567890' },
  shipping: null,
  idempotencyKey: 'key-12345678',
  returnUrl: 'http://localhost:3000/en/checkout/return',
};

const placed = {
  id: 'order-1',
  number: 'INV-20261210-0007',
  subtotal: 110_000n,
  shippingCost: 15_000n,
  total: 125_000n,
  reservedUntil: new Date(Date.now() + 30 * 60_000),
  lines: [
    {
      name: { id: 'Kopi Gayo', en: 'Gayo Coffee' },
      options: [{ name: { id: 'Ukuran', en: 'Size' }, value: { id: '250 g', en: '250 g' } }],
      price: 55_000n,
      quantity: 2,
    },
  ],
};

let payments: FakePayment;

beforeEach(() => {
  vi.resetAllMocks();
  payments = createFakePayment();
  setPayments(payments);
  orders.findOrderForIdempotencyKey.mockResolvedValue(null);
  checkout.placeOrder.mockResolvedValue(placed);
});

afterEach(() => {
  setPayments(undefined);
});

describe('submitCheckout', () => {
  it('places the order, starts a payment that expires with it, and empties the cart', async () => {
    const { result, isNew } = await submitCheckout(input);

    const [payment] = payments.payments.values();
    expect(payment?.request).toMatchObject({
      orderNumber: 'INV-20261210-0007',
      amount: 125_000n,
      description: 'Order INV-20261210-0007',
      items: [{ name: 'Gayo Coffee (250 g)', quantity: 2, price: 55_000n }],
      shippingCost: 15_000n,
      returnUrl: `http://localhost:3000/en/checkout/return?order=INV-20261210-0007&token=${encodeURIComponent(token)}`,
    });
    expect(payment?.request.expiresInSeconds).toBeGreaterThan(29 * 60);
    expect(orders.recordPayment).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'order-1', provider: 'fake', amount: 125_000n }),
    );
    expect(cart.emptyCart).toHaveBeenCalledWith({ guestTokenHash: 'hash' });
    expect(emails.queueOrderEmail).toHaveBeenCalledWith('order.received', 'order-1');
    expect(isNew).toBe(true);
    expect(result).toMatchObject({
      orderNumber: 'INV-20261210-0007',
      statusToken: token,
      status: 'pending_payment',
      total: 125_000,
    });
  });

  it('returns the order of an earlier submit with the same key and the same customer', async () => {
    orders.findOrderForIdempotencyKey.mockResolvedValue({
      number: 'INV-20261210-0007',
      status: 'pending_payment',
      userId: null,
      email: 'budi@example.com',
      total: 125_000n,
      payments: [
        { checkoutUrl: 'https://pay.example/1', expiresAt: new Date('2026-12-10T10:30:00Z') },
      ],
    });

    const { result, isNew } = await submitCheckout(input);

    expect(isNew).toBe(false);
    expect(checkout.placeOrder).not.toHaveBeenCalled();
    expect(result).toEqual({
      orderNumber: 'INV-20261210-0007',
      statusToken: token,
      status: 'pending_payment',
      total: 125_000,
      checkoutUrl: 'https://pay.example/1',
      expiresAt: '2026-12-10T10:30:00.000Z',
    });
  });

  it('throws IDEMPOTENCY_KEY_REUSED when the key belongs to another customer', async () => {
    orders.findOrderForIdempotencyKey.mockResolvedValue({
      userId: 'someone-else',
      email: 'budi@example.com',
      payments: [],
    });

    await expect(submitCheckout(input)).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
  });

  it('cancels the order and keeps the cart when the payment cannot be started', async () => {
    setPayments({
      ...payments,
      createPayment: () => Promise.reject(new PaymentProviderError('Xendit 503', 503)),
    });

    await expect(submitCheckout(input)).rejects.toMatchObject({
      code: 'PAYMENT_PROVIDER_ERROR',
      status: 502,
    });
    expect(cancel.cancelUnpaidOrder).toHaveBeenCalledWith('order-1', null);
    expect(cart.emptyCart).not.toHaveBeenCalled();
    expect(emails.queueOrderEmail).not.toHaveBeenCalled();
  });

  it('places the order even when its email cannot be queued', async () => {
    emails.queueOrderEmail.mockRejectedValue(new Error('database busy'));

    await expect(submitCheckout(input)).resolves.toMatchObject({ isNew: true });
  });
});

describe('storeReturnUrl', () => {
  it('adds the order number and its status token to a store page', () => {
    const url = new URL(storeReturnUrl('http://localhost:3000/id/checkout/return?x=1', 'INV-1'));

    expect(url.origin + url.pathname).toBe('http://localhost:3000/id/checkout/return');
    expect(url.searchParams.get('x')).toBe('1');
    expect(url.searchParams.get('order')).toBe('INV-1');
    expect(readOrderStatusToken(url.searchParams.get('token') ?? '')).toBe('INV-1');
  });

  it('refuses a page outside the store', () => {
    expect(() => storeReturnUrl('https://evil.example/return', 'INV-1')).toThrow(
      expect.objectContaining({ code: 'VALIDATION_ERROR' }),
    );
  });
});

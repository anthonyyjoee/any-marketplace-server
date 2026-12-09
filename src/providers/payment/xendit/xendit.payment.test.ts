import { describe, expect, it, vi } from 'vitest';

import type { CreatePaymentRequest } from '../payment.provider';
import { PaymentProviderError } from '../payment.provider';
import { createXenditPayment } from './xendit.payment';

/** An invoice as Xendit's test mode returned it (2026-12-10), without the payment-channel lists. */
const RECORDED_INVOICE = {
  id: '6b198dc0738ceae1d8b6d48c',
  external_id: 'INV-20261210-0001',
  user_id: '62b204556750c82532ce872e',
  status: 'PENDING',
  merchant_name: 'Test merchant',
  locale: 'id',
  amount: 125000,
  payer_email: 'buyer@example.com',
  description: 'Order INV-20261210-0001',
  expiry_date: '2026-12-09T17:50:01.064Z',
  invoice_url: 'https://checkout-staging.xendit.co/web/6b198dc0738ceae1d8b6d48c',
  should_send_email: false,
  created: '2026-12-09T17:20:01.227Z',
  updated: '2026-12-09T17:20:01.227Z',
  currency: 'IDR',
  items: [{ name: 'Kopi Gayo 250 g', quantity: 2, price: 55000 }],
  fees: [{ type: 'Shipping', value: 15000 }],
  metadata: null,
};

const request: CreatePaymentRequest = {
  orderNumber: 'INV-20261210-0001',
  amount: 125_000n,
  description: 'Order INV-20261210-0001',
  customer: { name: 'Budi', email: 'buyer@example.com', phone: '+6281234567890' },
  items: [{ name: 'Kopi Gayo 250 g', quantity: 2, price: 55_000n }],
  shippingCost: 15_000n,
  expiresInSeconds: 1800,
  returnUrl: 'https://store.example/id/checkout/return?order=INV-20261210-0001',
  locale: 'id',
};

function answer(status: number, body: unknown) {
  return vi.fn<typeof fetch>(() => Promise.resolve(Response.json(body, { status })));
}

function xenditWith(fetchFn: typeof fetch) {
  return createXenditPayment({ secretKey: 'xnd_development_test', fetch: fetchFn });
}

describe('Xendit createPayment', () => {
  it('creates an invoice with basic auth and returns its page and expiry', async () => {
    const fetchFn = answer(200, RECORDED_INVOICE);

    const payment = await xenditWith(fetchFn).createPayment(request);

    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('https://api.xendit.co/v2/invoices');
    expect(init?.headers).toMatchObject({
      authorization: `Basic ${Buffer.from('xnd_development_test:').toString('base64')}`,
    });
    expect(JSON.parse(init?.body as string)).toMatchObject({
      external_id: 'INV-20261210-0001',
      amount: 125000,
      currency: 'IDR',
      invoice_duration: 1800,
      items: [{ name: 'Kopi Gayo 250 g', quantity: 2, price: 55000 }],
      fees: [{ type: 'Shipping', value: 15000 }],
      success_redirect_url: request.returnUrl,
      failure_redirect_url: request.returnUrl,
      locale: 'id',
    });
    expect(payment).toEqual({
      providerRef: '6b198dc0738ceae1d8b6d48c',
      checkoutUrl: 'https://checkout-staging.xendit.co/web/6b198dc0738ceae1d8b6d48c',
      expiresAt: new Date('2026-12-09T17:50:01.064Z'),
    });
  });

  it('sends no fees without shipping', async () => {
    const fetchFn = answer(200, RECORDED_INVOICE);

    await xenditWith(fetchFn).createPayment({ ...request, shippingCost: 0n });

    const body = JSON.parse(fetchFn.mock.calls[0]?.[1]?.body as string) as { fees: unknown[] };
    expect(body.fees).toEqual([]);
  });

  it('throws a provider error with Xendit error code', async () => {
    const fetchFn = answer(400, { error_code: 'API_VALIDATION_ERROR', message: 'Invalid amount' });

    await expect(xenditWith(fetchFn).createPayment(request)).rejects.toThrow(
      new PaymentProviderError('Xendit 400 API_VALIDATION_ERROR: Invalid amount', 400),
    );
  });

  it('throws a provider error when Xendit cannot be reached', async () => {
    const fetchFn = vi.fn<typeof fetch>(() => Promise.reject(new TypeError('fetch failed')));

    await expect(xenditWith(fetchFn).createPayment(request)).rejects.toThrow(
      'Xendit unreachable: TypeError',
    );
  });
});

describe('Xendit getPayment', () => {
  it('reads a pending invoice', async () => {
    const fetchFn = answer(200, RECORDED_INVOICE);

    const state = await xenditWith(fetchFn).getPayment('6b198dc0738ceae1d8b6d48c');

    expect(fetchFn.mock.calls[0]?.[0]).toBe(
      'https://api.xendit.co/v2/invoices/6b198dc0738ceae1d8b6d48c',
    );
    expect(state).toEqual({
      providerRef: '6b198dc0738ceae1d8b6d48c',
      orderNumber: 'INV-20261210-0001',
      status: 'pending',
      amount: 125_000n,
      method: null,
      paidAt: null,
    });
  });

  it.each([
    ['PAID', 'paid'],
    ['SETTLED', 'paid'],
    ['EXPIRED', 'expired'],
  ])('maps %s to %s, with how it was paid', async (status, expected) => {
    const paid = {
      ...RECORDED_INVOICE,
      status,
      payment_method: 'BANK_TRANSFER',
      payment_channel: 'BCA',
      paid_at: '2026-12-09T17:30:00.000Z',
    };

    const state = await xenditWith(answer(200, paid)).getPayment(RECORDED_INVOICE.id);

    expect(state).toMatchObject({
      status: expected,
      method: 'BANK_TRANSFER BCA',
      paidAt: new Date('2026-12-09T17:30:00.000Z'),
    });
  });

  it('throws a provider error for an unexpected answer', async () => {
    const fetchFn = answer(200, { ...RECORDED_INVOICE, status: 'UNKNOWN' });

    await expect(xenditWith(fetchFn).getPayment('x')).rejects.toThrow('unexpected response');
  });
});

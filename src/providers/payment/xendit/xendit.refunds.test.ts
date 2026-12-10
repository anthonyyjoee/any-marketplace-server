import { describe, expect, it, vi } from 'vitest';

import { PaymentRefundError } from '../payment.provider';
import { createXenditPayment } from './xendit.payment';

/** A paid QRIS invoice as Xendit's test mode returned it (2026-12-10), trimmed. */
const PAID_INVOICE = {
  id: '6b1a1ef9522d7359795a8fba',
  external_id: 'INV-20261210-0002',
  status: 'PAID',
  amount: 212000,
  paid_amount: 212000,
  paid_at: '2026-12-10T03:46:36.621Z',
  payment_method: 'QR_CODE',
  payment_channel: 'QRIS',
  payment_id: 'qrpy_c4eb0cd4-2153-4519-8172-4061a49b8f56',
  expiry_date: '2026-12-10T04:09:36.673Z',
  invoice_url: 'https://checkout-staging.xendit.co/web/6b1a1ef9522d7359795a8fba',
  currency: 'IDR',
};

/** A refund as the Payments API documents it. */
const REFUND = {
  refund_id: 'rfd-6f1a2b3c-4d5e-6f70-8192-a3b4c5d6e7f8',
  reference_id: '9d1e8f2a-3b4c-4d5e-8f6a-7b8c9d0e1f2a',
  payment_id: PAID_INVOICE.payment_id,
  status: 'PENDING',
  amount: 50000,
  currency: 'IDR',
  channel_code: 'QRIS',
  reason: 'OTHERS',
  failure_code: null,
};

function answers(...replies: [number, unknown][]) {
  const fetchFn = vi.fn<typeof fetch>();
  for (const [status, body] of replies) {
    fetchFn.mockResolvedValueOnce(Response.json(body, { status }));
  }
  return fetchFn;
}

const xenditWith = (fetchFn: typeof fetch) =>
  createXenditPayment({ secretKey: 'xnd_development_test', callbackToken: 'tok', fetch: fetchFn });

const refundRequest = {
  reference: REFUND.reference_id,
  providerRef: PAID_INVOICE.id,
  amount: 50_000n,
};

describe('Xendit refund', () => {
  it('refunds the invoice’s payment through the Payments API', async () => {
    const fetchFn = answers([200, PAID_INVOICE], [200, REFUND]);

    const state = await xenditWith(fetchFn).refund?.(refundRequest);

    const [url, init] = fetchFn.mock.calls[1] ?? [];
    expect(url).toBe('https://api.xendit.co/v3/refunds');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({ 'api-version': '2024-11-11' });
    expect(JSON.parse(init?.body as string)).toEqual({
      reference_id: REFUND.reference_id,
      payment_id: 'qrpy_c4eb0cd4-2153-4519-8172-4061a49b8f56',
      amount: 50000,
      reason: 'OTHERS',
      metadata: { order: 'INV-20261210-0002' },
    });
    expect(state).toEqual({
      reference: REFUND.reference_id,
      providerRef: REFUND.refund_id,
      status: 'pending',
      failureCode: null,
    });
  });

  it.each([
    ['REFUND_NOT_SUPPORTED', 'not_supported'],
    ['PARTIAL_REFUND_NOT_SUPPORTED', 'partial_not_supported'],
    ['REFUND_AMOUNT_EXCEEDED', 'amount_exceeded'],
  ])('turns %s into a refund error (%s)', async (code, reason) => {
    const fetchFn = answers([200, PAID_INVOICE], [400, { error_code: code, message: 'No' }]);

    await expect(xenditWith(fetchFn).refund?.(refundRequest)).rejects.toMatchObject({
      name: 'PaymentRefundError',
      reason,
    });
  });

  it('can’t refund an invoice paid without a refundable payment, such as a virtual account', async () => {
    const virtualAccount = {
      ...PAID_INVOICE,
      payment_method: 'BANK_TRANSFER',
      payment_id: undefined,
    };
    const fetchFn = answers([200, virtualAccount]);

    await expect(xenditWith(fetchFn).refund?.(refundRequest)).rejects.toBeInstanceOf(
      PaymentRefundError,
    );
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('passes other failures on as provider errors', async () => {
    const fetchFn = answers(
      [200, PAID_INVOICE],
      [503, { error_code: 'CHANNEL_UNAVAILABLE', message: 'Down' }],
    );

    await expect(xenditWith(fetchFn).refund?.(refundRequest)).rejects.toMatchObject({
      name: 'PaymentProviderError',
      code: 'CHANNEL_UNAVAILABLE',
    });
  });
});

describe('Xendit refund callback', () => {
  const xendit = xenditWith(vi.fn<typeof fetch>());

  it('reads a refund callback with the right token', () => {
    const callback = xendit.parseCallback?.({
      headers: { 'x-callback-token': 'tok' },
      body: {
        event: 'refund.succeeded',
        business_id: '62b204556750c82532ce872e',
        created: '2026-12-10T05:00:00.000Z',
        data: { ...REFUND, status: 'SUCCEEDED' },
      },
    });

    expect(callback).toEqual({
      eventId: `refund:${REFUND.refund_id}:SUCCEEDED`,
      type: 'refund.succeeded',
      refund: {
        reference: REFUND.reference_id,
        providerRef: REFUND.refund_id,
        status: 'succeeded',
        failureCode: null,
      },
    });
  });

  it('refuses a refund callback it can’t read, and one without the token', () => {
    const read = (headers: Record<string, string>, body: unknown) => () =>
      xendit.parseCallback?.({ headers, body });

    expect(read({ 'x-callback-token': 'tok' }, { event: 'refund.lost', data: {} })).toThrow(
      'Not a Xendit refund callback',
    );
    expect(read({}, { event: 'refund.succeeded', data: REFUND })).toThrow('token');
  });
});

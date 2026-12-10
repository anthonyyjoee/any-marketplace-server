import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppError } from '@/lib/errors/app-error';
import { createFakePayment } from '@/providers/payment/fake/fake.payment';
import { setPayments } from '@/providers/payment/payment';
import type { PaymentCallback, RefundCallback } from '@/providers/payment/payment.provider';
import { PaymentCallbackError } from '@/providers/payment/payment.provider';

import { receivePaymentCallback } from './webhooks.service';

const repository = vi.hoisted(() => ({
  claimWebhookEvent: vi.fn(),
  markWebhookEventProcessed: vi.fn(),
}));
const orders = vi.hoisted(() => ({ applyPaymentUpdate: vi.fn() }));
const refunds = vi.hoisted(() => ({ applyRefundUpdate: vi.fn() }));
const tx = vi.hoisted(() => ({ tx: true }));

vi.mock('./webhooks.repository', () => repository);
vi.mock('@/modules/orders/orders.payment.service', () => orders);
vi.mock('@/modules/orders/orders.refunds.service', () => refunds);
vi.mock('@/lib/db', () => ({
  prisma: { $transaction: (work: (client: object) => unknown) => work(tx) },
}));

const now = new Date('2026-12-10T10:30:00Z');
const request = { headers: { 'x-callback-token': 'tok' }, body: {} };

const callback: PaymentCallback = {
  eventId: 'invoice:inv-1:PAID',
  type: 'invoice.paid',
  payment: {
    providerRef: 'inv-1',
    orderNumber: 'INV-20261210-0001',
    status: 'paid',
    amount: 70_000n,
    method: 'QRIS',
    paidAt: now,
  },
  raw: {},
};

/** A Xendit-named provider whose callbacks read as `parse` says. */
function xenditReading(parse: () => PaymentCallback | RefundCallback): void {
  setPayments({ ...createFakePayment(), name: 'xendit', parseCallback: parse });
}

beforeEach(() => {
  vi.resetAllMocks();
  repository.claimWebhookEvent.mockResolvedValue({ id: 'event-1', processedAt: null });
});

afterEach(() => {
  setPayments(undefined);
});

describe('receivePaymentCallback', () => {
  it('records a new event, applies it and marks it processed', async () => {
    xenditReading(() => callback);

    const outcome = await receivePaymentCallback('xendit', request, now);

    expect(outcome).toBe('processed');
    expect(repository.claimWebhookEvent).toHaveBeenCalledWith(tx, {
      provider: 'xendit',
      eventId: 'invoice:inv-1:PAID',
      type: 'invoice.paid',
    });
    expect(orders.applyPaymentUpdate).toHaveBeenCalledWith(
      tx,
      { provider: 'xendit', state: callback.payment, raw: callback.raw },
      now,
    );
    expect(repository.markWebhookEventProcessed).toHaveBeenCalledWith(tx, 'event-1', now);
  });

  it('applies a refund callback to the refund it names', async () => {
    const refundCallback: RefundCallback = {
      eventId: 'refund:rfd-1:SUCCEEDED',
      type: 'refund.succeeded',
      refund: {
        reference: 'refund-1',
        providerRef: 'rfd-1',
        status: 'succeeded',
        failureCode: null,
      },
    };
    xenditReading(() => refundCallback);

    const outcome = await receivePaymentCallback('xendit', request, now);

    expect(outcome).toBe('processed');
    expect(refunds.applyRefundUpdate).toHaveBeenCalledWith(
      tx,
      'xendit',
      refundCallback.refund,
      now,
    );
    expect(orders.applyPaymentUpdate).not.toHaveBeenCalled();
  });

  it('changes nothing for an event processed before', async () => {
    xenditReading(() => callback);
    repository.claimWebhookEvent.mockResolvedValue({ id: 'event-1', processedAt: now });

    const outcome = await receivePaymentCallback('xendit', request, now);

    expect(outcome).toBe('duplicate');
    expect(orders.applyPaymentUpdate).not.toHaveBeenCalled();
    expect(repository.markWebhookEventProcessed).not.toHaveBeenCalled();
  });

  it('leaves the event unprocessed when applying it fails, so a retry applies it', async () => {
    xenditReading(() => callback);
    orders.applyPaymentUpdate.mockRejectedValue(new Error('database down'));

    await expect(receivePaymentCallback('xendit', request, now)).rejects.toThrow('database down');
    expect(repository.markWebhookEventProcessed).not.toHaveBeenCalled();
  });

  it.each([
    ['unauthenticated', new AppError('UNAUTHENTICATED', 401, 'Callback not verified')],
    ['invalid', new AppError('VALIDATION_ERROR', 400, 'Not a callback this provider sends')],
  ] as const)('answers an %s callback with an error, recording nothing', async (reason, error) => {
    xenditReading(() => {
      throw new PaymentCallbackError(reason, 'no');
    });

    await expect(receivePaymentCallback('xendit', request, now)).rejects.toThrow(error);
    expect(repository.claimWebhookEvent).not.toHaveBeenCalled();
  });

  it('is not found while payments go through another provider', async () => {
    setPayments(createFakePayment());

    await expect(receivePaymentCallback('xendit', request, now)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
  });

  it('is not found when the provider takes no callbacks', async () => {
    // The fake has no parseCallback.
    setPayments({ ...createFakePayment(), name: 'xendit' });

    await expect(receivePaymentCallback('xendit', request, now)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

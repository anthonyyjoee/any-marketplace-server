import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppError } from '@/lib/errors/app-error';
import type { PaymentState } from '@/providers/payment/payment.provider';

import { applyPaymentUpdate } from './orders.payment.service';

const repository = vi.hoisted(() => ({
  countPhysicalItems: vi.fn(),
  findPaymentByRef: vi.fn(),
  lockOrder: vi.fn(),
  updateOrder: vi.fn(),
  updatePayment: vi.fn(),
  findReleasedReservations: vi.fn(),
  markReservationsHeld: vi.fn(),
  withSavepoint: vi.fn((_tx: unknown, work: () => Promise<unknown>) => work()),
}));
const cancel = vi.hoisted(() => ({ cancelUnpaidOrderIn: vi.fn() }));
const stock = vi.hoisted(() => ({ takeStock: vi.fn() }));
const audit = vi.hoisted(() => ({ recordAudit: vi.fn() }));
const downloads = vi.hoisted(() => ({ createDownloads: vi.fn() }));
const keys = vi.hoisted(() => ({ assignLicenseKeys: vi.fn() }));
const emails = vi.hoisted(() => ({ queueOrderEmail: vi.fn() }));
const tx = vi.hoisted(() => ({ tx: true }) as never);

vi.mock('./orders.repository', () => repository);
vi.mock('./orders.cancel.service', () => cancel);
vi.mock('@/modules/products/products.stock.service', () => stock);
vi.mock('@/modules/audit/audit.service', () => audit);
vi.mock('@/modules/downloads/downloads.service', () => downloads);
vi.mock('@/modules/downloads/downloads.keys.service', () => keys);
vi.mock('@/modules/emails/emails.service', () => emails);

const now = new Date('2026-12-10T10:30:00Z');
const paidAt = new Date('2026-12-10T10:20:00Z');
const NUMBER = 'INV-20261210-0001';

const paid: PaymentState = {
  providerRef: 'inv-1',
  orderNumber: NUMBER,
  status: 'paid',
  amount: 70_000n,
  method: 'QRIS',
  paidAt,
};

function withOrder(status: string, paymentStatus = 'pending') {
  repository.findPaymentByRef.mockResolvedValue({
    id: 'pay-1',
    orderId: 'order-1',
    status: paymentStatus,
    amount: 70_000n,
  });
  repository.lockOrder.mockResolvedValue({ number: NUMBER, status });
}

beforeEach(() => {
  vi.resetAllMocks();
  repository.withSavepoint.mockImplementation((_tx: unknown, work: () => Promise<unknown>) =>
    work(),
  );
  repository.countPhysicalItems.mockResolvedValue(1);
  keys.assignLicenseKeys.mockResolvedValue({ assigned: 0, short: [], low: [] });
  downloads.createDownloads.mockResolvedValue(0);
  repository.findReleasedReservations.mockResolvedValue([
    { id: 'r1', variantId: 'v1', quantity: 2, poolId: 'pool-1' },
  ]);
});

describe('applyPaymentUpdate when paid', () => {
  it('marks the payment and its pending order paid, with an audit record', async () => {
    withOrder('pending_payment');

    const outcome = await applyPaymentUpdate(
      tx,
      { provider: 'xendit', state: paid, raw: { id: 'inv-1' } },
      now,
    );

    expect(outcome).toBe('paid');
    expect(repository.findPaymentByRef).toHaveBeenCalledWith(tx, 'xendit', 'inv-1');
    expect(repository.updatePayment).toHaveBeenCalledWith(tx, 'pay-1', {
      status: 'paid',
      method: 'QRIS',
      paidAt,
      raw: { id: 'inv-1' },
    });
    expect(repository.updateOrder).toHaveBeenCalledWith(tx, 'order-1', {
      status: 'paid',
      paidAt,
      cancelledAt: null,
    });
    expect(audit.recordAudit).toHaveBeenCalledWith(tx, {
      actorId: null,
      entity: 'order',
      entityId: 'order-1',
      action: 'status.update',
      before: { status: 'pending_payment' },
      after: { status: 'paid' },
    });
    expect(downloads.createDownloads).toHaveBeenCalledWith(tx, 'order-1');
    expect(keys.assignLicenseKeys).toHaveBeenCalledWith(tx, 'order-1', paidAt);
    expect(emails.queueOrderEmail.mock.calls).toEqual([
      ['order.paid', 'order-1', tx],
      ['admin.new-order', 'order-1', tx],
    ]);
  });

  it('queues the digital products email when something was delivered', async () => {
    withOrder('pending_payment');
    downloads.createDownloads.mockResolvedValue(1);

    await applyPaymentUpdate(tx, { provider: 'xendit', state: paid }, now);

    expect(emails.queueOrderEmail).toHaveBeenCalledWith('order.digital', 'order-1', tx);
  });

  it('warns the admins when the sale left license keys running low', async () => {
    withOrder('pending_payment');
    keys.assignLicenseKeys.mockResolvedValue({
      assigned: 1,
      short: [],
      low: [{ productId: 'p1', left: 3 }],
    });

    await applyPaymentUpdate(tx, { provider: 'xendit', state: paid }, now);

    expect(emails.queueOrderEmail).toHaveBeenCalledWith('admin.low-keys', 'order-1', tx);
  });

  it('completes an order with nothing to ship once its digital items are delivered', async () => {
    withOrder('pending_payment');
    repository.countPhysicalItems.mockResolvedValue(0);

    const outcome = await applyPaymentUpdate(tx, { provider: 'xendit', state: paid }, now);

    expect(outcome).toBe('paid');
    expect(repository.updateOrder).toHaveBeenLastCalledWith(tx, 'order-1', {
      status: 'completed',
      completedAt: paidAt,
    });
    expect(audit.recordAudit).toHaveBeenLastCalledWith(
      tx,
      expect.objectContaining({ before: { status: 'paid' }, after: { status: 'completed' } }),
    );
  });

  it('keeps a digital-only order paid while it is short of license keys', async () => {
    withOrder('pending_payment');
    repository.countPhysicalItems.mockResolvedValue(0);
    keys.assignLicenseKeys.mockResolvedValue({
      assigned: 0,
      short: [{ orderItemId: 'item-1', missing: 1 }],
      low: [],
    });

    await applyPaymentUpdate(tx, { provider: 'xendit', state: paid }, now);

    expect(repository.updateOrder).toHaveBeenCalledTimes(1);
    expect(repository.updateOrder).toHaveBeenCalledWith(
      tx,
      'order-1',
      expect.objectContaining({ status: 'paid' }),
    );
  });

  it('changes nothing for an order already paid', async () => {
    withOrder('paid', 'paid');

    const outcome = await applyPaymentUpdate(tx, { provider: 'xendit', state: paid }, now);

    expect(outcome).toBe('unchanged');
    expect(repository.updatePayment).not.toHaveBeenCalled();
    expect(repository.updateOrder).not.toHaveBeenCalled();
  });

  it('re-opens a cancelled order when its stock can be taken again', async () => {
    withOrder('cancelled', 'expired');

    const outcome = await applyPaymentUpdate(tx, { provider: 'xendit', state: paid }, now);

    expect(outcome).toBe('revived');
    expect(stock.takeStock).toHaveBeenCalledWith(
      tx,
      [{ id: 'r1', variantId: 'v1', quantity: 2, poolId: 'pool-1' }],
      { actorId: null, orderNumber: NUMBER },
    );
    expect(repository.markReservationsHeld).toHaveBeenCalledWith(tx, ['r1']);
    expect(repository.updateOrder).toHaveBeenCalledWith(tx, 'order-1', {
      status: 'paid',
      paidAt,
      cancelledAt: null,
    });
    expect(audit.recordAudit).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        before: { status: 'cancelled' },
        after: { status: 'paid', reason: 'late payment' },
      }),
    );
    expect(downloads.createDownloads).toHaveBeenCalledWith(tx, 'order-1');
    expect(keys.assignLicenseKeys).toHaveBeenCalledWith(tx, 'order-1', paidAt);
  });

  it('keeps a cancelled order cancelled, payment recorded, when its stock is gone', async () => {
    withOrder('cancelled', 'expired');
    stock.takeStock.mockRejectedValue(new AppError('OUT_OF_STOCK', 409, 'Not enough'));

    const outcome = await applyPaymentUpdate(tx, { provider: 'xendit', state: paid }, now);

    expect(outcome).toBe('refund_needed');
    expect(repository.updatePayment).toHaveBeenCalledWith(
      tx,
      'pay-1',
      expect.objectContaining({ status: 'paid' }),
    );
    expect(repository.updateOrder).not.toHaveBeenCalled();
    expect(repository.markReservationsHeld).not.toHaveBeenCalled();
    expect(downloads.createDownloads).not.toHaveBeenCalled();
    expect(keys.assignLicenseKeys).not.toHaveBeenCalled();
    expect(emails.queueOrderEmail).not.toHaveBeenCalled();
  });

  it('ignores a payment whose amount differs', async () => {
    withOrder('pending_payment');

    const outcome = await applyPaymentUpdate(
      tx,
      { provider: 'xendit', state: { ...paid, amount: 1_000n } },
      now,
    );

    expect(outcome).toBe('ignored');
    expect(repository.updatePayment).not.toHaveBeenCalled();
    expect(repository.updateOrder).not.toHaveBeenCalled();
  });

  it.each([
    ['a payment it has no record of', null, NUMBER],
    ['a payment for another order number', { id: 'pay-1', orderId: 'order-1' }, 'INV-X'],
  ])('ignores %s', async (_case, payment, orderNumber) => {
    repository.findPaymentByRef.mockResolvedValue(payment);
    repository.lockOrder.mockResolvedValue({ number: NUMBER, status: 'pending_payment' });

    const outcome = await applyPaymentUpdate(
      tx,
      { provider: 'xendit', state: { ...paid, orderNumber } },
      now,
    );

    expect(outcome).toBe('ignored');
    expect(repository.updateOrder).not.toHaveBeenCalled();
  });
});

describe('applyPaymentUpdate when expired or failed', () => {
  it.each(['expired', 'failed'] as const)(
    'marks the payment %s and cancels the order',
    async (status) => {
      withOrder('pending_payment');
      cancel.cancelUnpaidOrderIn.mockResolvedValue(true);

      const outcome = await applyPaymentUpdate(
        tx,
        { provider: 'xendit', state: { ...paid, status, paidAt: null } },
        now,
      );

      expect(outcome).toBe('cancelled');
      expect(repository.updatePayment).toHaveBeenCalledWith(tx, 'pay-1', { status });
      expect(cancel.cancelUnpaidOrderIn).toHaveBeenCalledWith(tx, 'order-1', null, now);
    },
  );

  it('changes nothing once the order has moved on', async () => {
    withOrder('paid', 'paid');
    cancel.cancelUnpaidOrderIn.mockResolvedValue(false);

    const outcome = await applyPaymentUpdate(
      tx,
      { provider: 'xendit', state: { ...paid, status: 'expired' } },
      now,
    );

    expect(outcome).toBe('unchanged');
    expect(repository.updatePayment).not.toHaveBeenCalled();
  });

  it('changes nothing while the payment is pending', async () => {
    withOrder('pending_payment');

    const outcome = await applyPaymentUpdate(
      tx,
      { provider: 'xendit', state: { ...paid, status: 'pending' } },
      now,
    );

    expect(outcome).toBe('unchanged');
    expect(cancel.cancelUnpaidOrderIn).not.toHaveBeenCalled();
  });
});

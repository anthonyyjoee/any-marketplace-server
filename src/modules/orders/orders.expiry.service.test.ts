import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createFakePayment } from '@/providers/payment/fake/fake.payment';
import type { FakePayment } from '@/providers/payment/fake/fake.payment';
import { setPayments } from '@/providers/payment/payment';

import { releaseExpiredOrders } from './orders.expiry.service';

const repository = vi.hoisted(() => ({
  findUnpaidOrdersBefore: vi.fn(),
  updatePaymentStatus: vi.fn(),
}));
const cancel = vi.hoisted(() => ({ cancelUnpaidOrder: vi.fn() }));

vi.mock('./orders.repository', () => repository);
vi.mock('./orders.cancel.service', () => cancel);

const now = new Date('2026-12-10T11:00:00Z');
let payments: FakePayment;

/** An unpaid order whose fake payment is in the given state. */
async function unpaidOrder(options: { status?: 'paid' | 'expired'; expiresAt?: Date } = {}) {
  const created = await payments.createPayment({
    orderNumber: 'INV-20261210-0001',
    amount: 70_000n,
    description: 'Order',
    customer: { name: 'Budi', email: 'b@example.com', phone: '+628123' },
    items: [],
    shippingCost: 0n,
    expiresInSeconds: 1800,
    returnUrl: 'http://localhost:3000/id/checkout/return',
    locale: 'id',
  });
  const stored = payments.payments.get(created.providerRef);
  if (stored && options.status) stored.status = options.status;
  return {
    id: 'order-1',
    payments: [
      {
        id: 'payment-1',
        provider: 'fake',
        providerRef: created.providerRef,
        expiresAt: options.expiresAt ?? new Date('2026-12-10T10:30:00Z'),
      },
    ],
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  payments = createFakePayment();
  setPayments(payments);
  cancel.cancelUnpaidOrder.mockResolvedValue(true);
});

afterEach(() => {
  setPayments(undefined);
});

describe('releaseExpiredOrders', () => {
  it('looks at orders placed more than 30 minutes ago', async () => {
    repository.findUnpaidOrdersBefore.mockResolvedValue([]);

    await releaseExpiredOrders(now);

    expect(repository.findUnpaidOrdersBefore).toHaveBeenCalledWith(
      new Date('2026-12-10T10:30:00Z'),
      50,
    );
  });

  it('cancels an order whose payment expired at the provider', async () => {
    repository.findUnpaidOrdersBefore.mockResolvedValue([await unpaidOrder({ status: 'expired' })]);

    expect(await releaseExpiredOrders(now)).toBe(1);

    expect(repository.updatePaymentStatus).toHaveBeenCalledWith('payment-1', 'expired');
    expect(cancel.cancelUnpaidOrder).toHaveBeenCalledWith('order-1', null, now);
  });

  it('leaves an order the provider says is paid, for the payment callback', async () => {
    repository.findUnpaidOrdersBefore.mockResolvedValue([await unpaidOrder({ status: 'paid' })]);

    expect(await releaseExpiredOrders(now)).toBe(0);

    expect(cancel.cancelUnpaidOrder).not.toHaveBeenCalled();
  });

  it('waits while a pending payment has not reached its expiry', async () => {
    const later = new Date('2026-12-10T11:01:00Z');
    repository.findUnpaidOrdersBefore.mockResolvedValue([await unpaidOrder({ expiresAt: later })]);

    expect(await releaseExpiredOrders(now)).toBe(0);
  });

  it('expires a pending payment past its expiry, and cancels the order', async () => {
    repository.findUnpaidOrdersBefore.mockResolvedValue([await unpaidOrder()]);

    expect(await releaseExpiredOrders(now)).toBe(1);

    expect(repository.updatePaymentStatus).toHaveBeenCalledWith('payment-1', 'expired');
  });

  it('goes by the payment expiry when the provider cannot be asked', async () => {
    const order = await unpaidOrder();
    vi.spyOn(payments, 'getPayment').mockRejectedValue(new Error('down'));
    repository.findUnpaidOrdersBefore.mockResolvedValue([order]);

    expect(await releaseExpiredOrders(now)).toBe(1);
  });

  it('cancels an order whose payment never started', async () => {
    repository.findUnpaidOrdersBefore.mockResolvedValue([{ id: 'order-2', payments: [] }]);

    expect(await releaseExpiredOrders(now)).toBe(1);

    expect(cancel.cancelUnpaidOrder).toHaveBeenCalledWith('order-2', null, now);
  });

  it('counts only the orders it actually cancelled', async () => {
    cancel.cancelUnpaidOrder.mockResolvedValue(false);
    repository.findUnpaidOrdersBefore.mockResolvedValue([{ id: 'order-2', payments: [] }]);

    expect(await releaseExpiredOrders(now)).toBe(0);
  });
});

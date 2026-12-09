import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createFakePayment } from '@/providers/payment/fake/fake.payment';
import type { FakePayment } from '@/providers/payment/fake/fake.payment';
import { setPayments } from '@/providers/payment/payment';

import { reconcilePendingPayments } from './orders.reconcile.service';

const repository = vi.hoisted(() => ({
  findPendingPaymentsBefore: vi.fn(),
  touchPayment: vi.fn(),
}));
const orders = vi.hoisted(() => ({ applyPaymentUpdate: vi.fn() }));
const tx = vi.hoisted(() => ({ tx: true }));

vi.mock('./orders.repository', () => repository);
vi.mock('./orders.payment.service', () => orders);
vi.mock('@/lib/db', () => ({
  prisma: { $transaction: (work: (client: object) => unknown) => work(tx) },
}));

const now = new Date('2026-12-10T10:30:00Z');
let payments: FakePayment;

async function started(): Promise<string> {
  const { providerRef } = await payments.createPayment({
    orderNumber: 'INV-20261210-0001',
    amount: 70_000n,
    description: 'Order',
    customer: { name: 'Budi', email: 'b@example.com', phone: '+6281234567890' },
    items: [{ name: 'Kopi', quantity: 1, price: 70_000n }],
    shippingCost: 0n,
    expiresInSeconds: 1800,
    returnUrl: 'https://store.example/id/checkout/return',
    locale: 'id',
  });
  return providerRef;
}

beforeEach(() => {
  vi.resetAllMocks();
  payments = createFakePayment();
  setPayments(payments);
  orders.applyPaymentUpdate.mockResolvedValue('paid');
});

afterEach(() => {
  setPayments(undefined);
});

describe('reconcilePendingPayments', () => {
  it('looks at payments started over 5 minutes ago with the current provider', async () => {
    repository.findPendingPaymentsBefore.mockResolvedValue([]);

    await reconcilePendingPayments(now);

    expect(repository.findPendingPaymentsBefore).toHaveBeenCalledWith(
      'fake',
      new Date('2026-12-10T10:25:00Z'),
      50,
    );
  });

  it('applies a payment the provider reports paid', async () => {
    const ref = await started();
    payments.pay(ref);
    repository.findPendingPaymentsBefore.mockResolvedValue([{ providerRef: ref }]);

    const changed = await reconcilePendingPayments(now);

    expect(changed).toBe(1);
    expect(orders.applyPaymentUpdate).toHaveBeenCalledWith(
      tx,
      {
        provider: 'fake',
        state: expect.objectContaining({ providerRef: ref, status: 'paid' }) as unknown,
      },
      now,
    );
    expect(repository.touchPayment).not.toHaveBeenCalled();
  });

  it('leaves a payment still pending for a later run', async () => {
    const ref = await started();
    repository.findPendingPaymentsBefore.mockResolvedValue([{ providerRef: ref }]);

    const changed = await reconcilePendingPayments(now);

    expect(changed).toBe(0);
    expect(orders.applyPaymentUpdate).not.toHaveBeenCalled();
    expect(repository.touchPayment).toHaveBeenCalledWith('fake', ref);
  });

  it('goes on with the others when the provider cannot say', async () => {
    const ref = await started();
    payments.pay(ref);
    repository.findPendingPaymentsBefore.mockResolvedValue([
      { providerRef: 'unknown' },
      { providerRef: ref },
    ]);

    const changed = await reconcilePendingPayments(now);

    expect(changed).toBe(1);
    expect(repository.touchPayment).toHaveBeenCalledWith('fake', 'unknown');
  });

  it('does not count a payment that is not ours to apply', async () => {
    const ref = await started();
    payments.pay(ref);
    repository.findPendingPaymentsBefore.mockResolvedValue([{ providerRef: ref }]);
    orders.applyPaymentUpdate.mockResolvedValue('ignored');

    expect(await reconcilePendingPayments(now)).toBe(0);
    expect(repository.touchPayment).toHaveBeenCalledWith('fake', ref);
  });
});

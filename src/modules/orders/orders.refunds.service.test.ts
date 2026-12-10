import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PaymentProviderError, PaymentRefundError } from '@/providers/payment/payment.provider';

import { refundOrder } from './orders.refunds.service';

const tx = vi.hoisted(() => ({}));
const db = vi.hoisted(() => ({
  prisma: { $transaction: vi.fn((work: (t: unknown) => unknown) => work(tx)) },
}));
const adminRepository = vi.hoisted(() => ({ lockOrderByNumber: vi.fn() }));
const refundsRepository = vi.hoisted(() => ({
  findPaidPayment: vi.fn(),
  insertRefund: vi.fn(),
  lockRefund: vi.fn(),
  sumRefunds: vi.fn(),
  updateRefund: vi.fn(),
}));
const repository = vi.hoisted(() => ({
  findHeldReservations: vi.fn(),
  lockOrder: vi.fn(),
  markReservationsReleased: vi.fn(),
  updateOrder: vi.fn(),
}));
const payments = vi.hoisted(() => ({ refund: vi.fn() }));
vi.mock('@/lib/db', () => db);
vi.mock('./orders.admin.repository', () => adminRepository);
vi.mock('./orders.refunds.repository', () => refundsRepository);
vi.mock('./orders.repository', () => repository);
vi.mock('./orders.admin.service', () => ({ getAdminOrder: vi.fn() }));
vi.mock('@/modules/audit/audit.service', () => ({ recordAudit: vi.fn() }));
vi.mock('@/modules/products/products.stock.service', () => ({ returnStock: vi.fn() }));
vi.mock('@/providers/payment/payment', () => ({
  getPayments: () => ({ name: 'xendit', refund: payments.refund }),
}));

const input = { amount: 50_000n, reason: 'Barang habis', method: 'provider' as const };

beforeEach(() => {
  vi.clearAllMocks();
  adminRepository.lockOrderByNumber.mockResolvedValue({
    id: 'order-1',
    number: 'INV-1',
    status: 'paid',
  });
  refundsRepository.findPaidPayment.mockResolvedValue({
    id: 'payment-1',
    provider: 'xendit',
    providerRef: 'inv-1',
    amount: 120_000n,
  });
  refundsRepository.sumRefunds.mockResolvedValue(0n);
  refundsRepository.insertRefund.mockResolvedValue('refund-1');
});

describe('refundOrder', () => {
  it('asks the provider with the refund’s id and keeps a pending answer pending', async () => {
    payments.refund.mockResolvedValue({
      reference: 'refund-1',
      providerRef: 'rfd-1',
      status: 'pending',
      failureCode: null,
    });

    await refundOrder('INV-1', input, 'admin-1');

    expect(refundsRepository.insertRefund).toHaveBeenCalledWith(tx, {
      paymentId: 'payment-1',
      amount: 50_000n,
      reason: 'Barang habis',
      method: 'provider',
      status: 'pending',
      providerRef: null,
      createdById: 'admin-1',
    });
    expect(payments.refund).toHaveBeenCalledWith({
      reference: 'refund-1',
      providerRef: 'inv-1',
      amount: 50_000n,
    });
    expect(refundsRepository.updateRefund).toHaveBeenCalledWith(tx, 'refund-1', {
      status: 'pending',
      providerRef: 'rfd-1',
    });
    expect(repository.updateOrder).not.toHaveBeenCalled();
  });

  it.each([
    ['not_supported', 'REFUND_NOT_SUPPORTED'],
    ['partial_not_supported', 'PARTIAL_REFUND_NOT_SUPPORTED'],
    ['amount_exceeded', 'REFUND_TOO_LARGE'],
  ] as const)('marks the refund failed when the provider refuses it (%s)', async (reason, code) => {
    payments.refund.mockRejectedValue(new PaymentRefundError(reason, 'No'));

    await expect(refundOrder('INV-1', input, 'admin-1')).rejects.toMatchObject({ code });
    expect(refundsRepository.updateRefund).toHaveBeenCalledWith(tx, 'refund-1', {
      status: 'failed',
    });
  });

  it('answers 502 when the provider fails', async () => {
    payments.refund.mockRejectedValue(new PaymentProviderError('Xendit 503', 503));

    await expect(refundOrder('INV-1', input, 'admin-1')).rejects.toMatchObject({
      code: 'PAYMENT_PROVIDER_ERROR',
      status: 502,
    });
  });

  it('counts refunds not failed against what was paid', async () => {
    refundsRepository.sumRefunds.mockResolvedValue(80_000n);

    await expect(refundOrder('INV-1', input, 'admin-1')).rejects.toMatchObject({
      code: 'REFUND_TOO_LARGE',
      details: { refundable: 40_000 },
    });
    expect(refundsRepository.sumRefunds).toHaveBeenCalledWith(tx, 'payment-1', [
      'pending',
      'succeeded',
    ]);
    expect(payments.refund).not.toHaveBeenCalled();
  });
});

describe('refundOrder by bank transfer', () => {
  it('records it as paid back at once, without asking the provider', async () => {
    repository.lockOrder.mockResolvedValue({ number: 'INV-1', status: 'paid' });
    refundsRepository.sumRefunds.mockResolvedValueOnce(0n).mockResolvedValueOnce(50_000n);

    await refundOrder(
      'INV-1',
      { ...input, method: 'manual_bank_transfer', transferRef: 'BCA 0912' },
      'admin-1',
    );

    expect(refundsRepository.insertRefund).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        method: 'manual_bank_transfer',
        status: 'succeeded',
        providerRef: 'BCA 0912',
      }),
    );
    expect(payments.refund).not.toHaveBeenCalled();
    expect(repository.updateOrder).not.toHaveBeenCalled();
  });
});

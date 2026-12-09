import { beforeEach, describe, expect, it, vi } from 'vitest';

import { cancelUnpaidOrder } from './orders.cancel.service';

const repository = vi.hoisted(() => ({
  lockOrder: vi.fn(),
  updateOrder: vi.fn(),
  findHeldReservations: vi.fn(),
  markReservationsReleased: vi.fn(),
}));
const stock = vi.hoisted(() => ({ returnStock: vi.fn() }));
const audit = vi.hoisted(() => ({ recordAudit: vi.fn() }));
const tx = vi.hoisted(() => ({ tx: true }));

vi.mock('./orders.repository', () => repository);
vi.mock('@/modules/products/products.stock.service', () => stock);
vi.mock('@/modules/audit/audit.service', () => audit);
vi.mock('@/lib/db', () => ({
  prisma: { $transaction: (work: (client: object) => unknown) => work(tx) },
}));

const now = new Date('2026-12-10T10:30:00Z');

beforeEach(() => {
  vi.resetAllMocks();
  repository.lockOrder.mockResolvedValue({
    number: 'INV-20261210-0001',
    status: 'pending_payment',
  });
  repository.findHeldReservations.mockResolvedValue([
    { id: 'r1', variantId: 'v1', quantity: 2, poolId: 'pool-1' },
  ]);
});

describe('cancelUnpaidOrder', () => {
  it('cancels the order, gives its stock back and marks the reservations released', async () => {
    const cancelled = await cancelUnpaidOrder('order-1', null, now);

    expect(cancelled).toBe(true);
    expect(repository.updateOrder).toHaveBeenCalledWith(tx, 'order-1', {
      status: 'cancelled',
      cancelledAt: now,
    });
    expect(audit.recordAudit).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        entity: 'order',
        entityId: 'order-1',
        action: 'status.update',
        after: { status: 'cancelled' },
      }),
    );
    expect(stock.returnStock).toHaveBeenCalledWith(
      tx,
      [{ id: 'r1', variantId: 'v1', quantity: 2, poolId: 'pool-1' }],
      { actorId: null, orderNumber: 'INV-20261210-0001' },
    );
    expect(repository.markReservationsReleased).toHaveBeenCalledWith(tx, ['r1'], now);
  });

  it('leaves an order that is no longer waiting for payment', async () => {
    repository.lockOrder.mockResolvedValue({ number: 'INV-1', status: 'paid' });

    const cancelled = await cancelUnpaidOrder('order-1');

    expect(cancelled).toBe(false);
    expect(repository.updateOrder).not.toHaveBeenCalled();
    expect(stock.returnStock).not.toHaveBeenCalled();
  });
});

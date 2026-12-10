import { beforeEach, describe, expect, it, vi } from 'vitest';

import { completeShippedOrders } from './orders.completion.service';
import { COMPLETION_BATCH_SIZE } from './orders.constants';

const tx = vi.hoisted(() => ({}));
const db = vi.hoisted(() => ({
  prisma: { $transaction: vi.fn((work: (t: unknown) => unknown) => work(tx)) },
}));
const repository = vi.hoisted(() => ({
  findShippedOrdersBefore: vi.fn(),
  lockOrder: vi.fn(),
  updateOrder: vi.fn(),
}));
const audit = vi.hoisted(() => ({ recordAudit: vi.fn() }));
vi.mock('@/lib/db', () => db);
vi.mock('./orders.repository', () => repository);
vi.mock('@/modules/audit/audit.service', () => audit);

const now = new Date('2026-12-20T03:00:00Z');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('completeShippedOrders', () => {
  it('looks for orders shipped over 7 days ago and completes those still shipped', async () => {
    repository.findShippedOrdersBefore.mockResolvedValueOnce(['a', 'b']);
    repository.lockOrder
      .mockResolvedValueOnce({ number: 'A', status: 'shipped' })
      .mockResolvedValueOnce({ number: 'B', status: 'refunded' });

    const completed = await completeShippedOrders(now);

    expect(repository.findShippedOrdersBefore).toHaveBeenCalledWith(
      new Date('2026-12-13T03:00:00Z'),
      COMPLETION_BATCH_SIZE,
    );
    expect(completed).toBe(1);
    expect(repository.updateOrder).toHaveBeenCalledTimes(1);
    expect(repository.updateOrder).toHaveBeenCalledWith(tx, 'a', {
      status: 'completed',
      completedAt: now,
    });
    expect(audit.recordAudit).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ actorId: null, entityId: 'a', before: { status: 'shipped' } }),
    );
  });

  it('keeps going while full batches come back', async () => {
    const full = Array.from({ length: COMPLETION_BATCH_SIZE }, (_, index) => `id-${index}`);
    repository.findShippedOrdersBefore.mockResolvedValueOnce(full).mockResolvedValueOnce(['last']);
    repository.lockOrder.mockResolvedValue({ number: 'X', status: 'delivered' });

    expect(await completeShippedOrders(now)).toBe(COMPLETION_BATCH_SIZE + 1);
    expect(repository.findShippedOrdersBefore).toHaveBeenCalledTimes(2);
  });
});

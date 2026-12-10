import { beforeEach, describe, expect, it, vi } from 'vitest';

import { changeOrderStatus } from './orders.admin.actions.service';

const tx = vi.hoisted(() => ({}));
const db = vi.hoisted(() => ({
  prisma: { $transaction: vi.fn((work: (t: unknown) => unknown) => work(tx)) },
}));
const adminRepository = vi.hoisted(() => ({ lockOrderByNumber: vi.fn() }));
const repository = vi.hoisted(() => ({ countPhysicalItems: vi.fn(), updateOrder: vi.fn() }));
const audit = vi.hoisted(() => ({ recordAudit: vi.fn() }));
const adminService = vi.hoisted(() => ({ getAdminOrder: vi.fn() }));
vi.mock('@/lib/db', () => db);
vi.mock('./orders.admin.repository', () => adminRepository);
vi.mock('./orders.repository', () => repository);
vi.mock('@/modules/audit/audit.service', () => audit);
vi.mock('./orders.admin.service', () => adminService);

const now = new Date('2026-12-12T03:00:00Z');
const order = { id: 'order-1', number: 'INV-20261210-0001' };

beforeEach(() => {
  vi.clearAllMocks();
  repository.countPhysicalItems.mockResolvedValue(1);
  adminService.getAdminOrder.mockResolvedValue({ number: order.number });
});

describe('changeOrderStatus', () => {
  it('moves the order and records who did it in the same transaction', async () => {
    adminRepository.lockOrderByNumber.mockResolvedValue({ ...order, status: 'delivered' });

    const result = await changeOrderStatus(order.number, 'completed', 'admin-1', now);

    expect(repository.updateOrder).toHaveBeenCalledWith(tx, 'order-1', {
      status: 'completed',
      completedAt: now,
    });
    expect(audit.recordAudit).toHaveBeenCalledWith(tx, {
      actorId: 'admin-1',
      entity: 'order',
      entityId: 'order-1',
      action: 'status.update',
      before: { status: 'delivered' },
      after: { status: 'completed' },
    });
    expect(result).toEqual({ number: order.number });
  });

  it('throws INVALID_STATUS_TRANSITION when the status doesn’t allow it', async () => {
    adminRepository.lockOrderByNumber.mockResolvedValue({ ...order, status: 'paid' });

    await expect(
      changeOrderStatus(order.number, 'completed', 'admin-1', now),
    ).rejects.toMatchObject({
      code: 'INVALID_STATUS_TRANSITION',
      status: 409,
      details: { from: 'paid', to: 'completed' },
    });
    expect(repository.updateOrder).not.toHaveBeenCalled();
    expect(audit.recordAudit).not.toHaveBeenCalled();
  });

  it('throws NOT_FOUND for an unknown order', async () => {
    adminRepository.lockOrderByNumber.mockResolvedValue(null);

    await expect(changeOrderStatus('INV-0', 'processing', 'admin-1')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

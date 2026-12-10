import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  cancelOrder,
  changeOrdersStatus,
  changeOrderStatus,
  resetItemDownloads,
  saveOrderNotes,
  shipOrder,
} from './orders.admin.actions.service';

const tx = vi.hoisted(() => ({}));
const db = vi.hoisted(() => ({
  prisma: { $transaction: vi.fn((work: (t: unknown) => unknown) => work(tx)) },
}));
const adminRepository = vi.hoisted(() => ({ lockOrderByNumber: vi.fn() }));
const repository = vi.hoisted(() => ({ countPhysicalItems: vi.fn(), updateOrder: vi.fn() }));
const audit = vi.hoisted(() => ({ recordAudit: vi.fn() }));
const adminService = vi.hoisted(() => ({ getAdminOrder: vi.fn() }));
const emails = vi.hoisted(() => ({ queueOrderEmail: vi.fn() }));
const cancelling = vi.hoisted(() => ({ cancelUnpaidOrderIn: vi.fn() }));
const downloads = vi.hoisted(() => ({ resetDownloadAllowance: vi.fn() }));
const shipping = vi.hoisted(() => ({
  getShipping: () => ({
    couriers: [
      { code: 'jne', name: 'JNE' },
      { code: 'sicepat', name: 'SiCepat' },
    ],
  }),
}));
vi.mock('@/lib/db', () => db);
vi.mock('./orders.admin.repository', () => adminRepository);
vi.mock('./orders.repository', () => repository);
vi.mock('@/modules/audit/audit.service', () => audit);
vi.mock('./orders.admin.service', () => adminService);
vi.mock('@/modules/emails/emails.service', () => emails);
vi.mock('./orders.cancel.service', () => cancelling);
vi.mock('@/modules/downloads/downloads.service', () => downloads);
vi.mock('@/providers/shipping/shipping', () => shipping);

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

describe('shipOrder', () => {
  it('saves the tracking number, marks it shipped, records it and queues the email', async () => {
    adminRepository.lockOrderByNumber.mockResolvedValue({ ...order, status: 'paid' });

    await shipOrder(order.number, { trackingNo: 'JNE123' }, 'admin-1', now);

    expect(repository.updateOrder).toHaveBeenCalledWith(tx, 'order-1', {
      status: 'shipped',
      shippedAt: now,
      trackingNo: 'JNE123',
    });
    expect(audit.recordAudit).toHaveBeenCalledWith(tx, {
      actorId: 'admin-1',
      entity: 'order',
      entityId: 'order-1',
      action: 'status.update',
      before: { status: 'paid' },
      after: { status: 'shipped', trackingNo: 'JNE123' },
    });
    expect(emails.queueOrderEmail).toHaveBeenCalledWith('order.shipped', 'order-1', tx);
  });

  it('replaces the courier chosen at checkout when another one took the parcel', async () => {
    adminRepository.lockOrderByNumber.mockResolvedValue({ ...order, status: 'processing' });

    await shipOrder(order.number, { trackingNo: 'SCP9', courier: 'sicepat' }, 'admin-1', now);

    expect(repository.updateOrder).toHaveBeenCalledWith(tx, 'order-1', {
      status: 'shipped',
      shippedAt: now,
      trackingNo: 'SCP9',
      courier: 'sicepat',
      courierService: null,
    });
  });

  it('refuses a courier the shipping provider doesn’t know, before touching the order', async () => {
    await expect(
      shipOrder(order.number, { trackingNo: 'X1', courier: 'pigeon' }, 'admin-1'),
    ).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ path: 'body.courier', message: 'Unknown courier' }],
    });
    expect(adminRepository.lockOrderByNumber).not.toHaveBeenCalled();
  });

  it('throws INVALID_STATUS_TRANSITION for an order with nothing to ship', async () => {
    adminRepository.lockOrderByNumber.mockResolvedValue({ ...order, status: 'paid' });
    repository.countPhysicalItems.mockResolvedValue(0);

    await expect(shipOrder(order.number, { trackingNo: 'X1' }, 'admin-1')).rejects.toMatchObject({
      code: 'INVALID_STATUS_TRANSITION',
      details: { from: 'paid', to: 'shipped' },
    });
    expect(emails.queueOrderEmail).not.toHaveBeenCalled();
  });
});

describe('saveOrderNotes', () => {
  it('saves the notes, and an empty text as none', async () => {
    adminRepository.lockOrderByNumber.mockResolvedValue({ ...order, status: 'paid' });

    await saveOrderNotes(order.number, 'Bungkus kado');
    await saveOrderNotes(order.number, '');

    expect(repository.updateOrder).toHaveBeenNthCalledWith(1, tx, 'order-1', {
      notes: 'Bungkus kado',
    });
    expect(repository.updateOrder).toHaveBeenNthCalledWith(2, tx, 'order-1', { notes: null });
  });
});

describe('cancelOrder', () => {
  it('cancels an unpaid order as the admin', async () => {
    adminRepository.lockOrderByNumber.mockResolvedValue({ ...order, status: 'pending_payment' });
    cancelling.cancelUnpaidOrderIn.mockResolvedValue(true);

    await cancelOrder(order.number, 'admin-1', now);

    expect(cancelling.cancelUnpaidOrderIn).toHaveBeenCalledWith(tx, 'order-1', 'admin-1', now);
  });

  it('throws INVALID_STATUS_TRANSITION for an order that isn’t waiting for payment', async () => {
    adminRepository.lockOrderByNumber.mockResolvedValue({ ...order, status: 'paid' });
    cancelling.cancelUnpaidOrderIn.mockResolvedValue(false);

    await expect(cancelOrder(order.number, 'admin-1', now)).rejects.toMatchObject({
      code: 'INVALID_STATUS_TRANSITION',
      details: { from: 'paid', to: 'cancelled' },
    });
  });
});

describe('resetItemDownloads', () => {
  it('resets the item and records how many downloads were used', async () => {
    adminRepository.lockOrderByNumber.mockResolvedValue({ ...order, status: 'completed' });
    downloads.resetDownloadAllowance.mockResolvedValue({ used: 5 });

    await resetItemDownloads(order.number, 'item-1', 'admin-1');

    expect(downloads.resetDownloadAllowance).toHaveBeenCalledWith(tx, 'order-1', 'item-1');
    expect(audit.recordAudit).toHaveBeenCalledWith(tx, {
      actorId: 'admin-1',
      entity: 'order',
      entityId: 'order-1',
      action: 'download.reset',
      before: { itemId: 'item-1', used: 5 },
      after: { itemId: 'item-1', used: 0 },
    });
  });

  it('throws NOT_FOUND for an item without downloads and records nothing', async () => {
    adminRepository.lockOrderByNumber.mockResolvedValue({ ...order, status: 'completed' });
    downloads.resetDownloadAllowance.mockResolvedValue(null);

    await expect(resetItemDownloads(order.number, 'item-1', 'admin-1')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(audit.recordAudit).not.toHaveBeenCalled();
  });
});

describe('changeOrdersStatus', () => {
  it('moves each order on its own and reports the ones that cannot move', async () => {
    adminRepository.lockOrderByNumber.mockImplementation((_tx, number: string) =>
      Promise.resolve(
        {
          'INV-1': { id: 'o1', number, status: 'paid' },
          'INV-2': { id: 'o2', number, status: 'completed' },
        }[number] ?? null,
      ),
    );

    const results = await changeOrdersStatus(['INV-1', 'INV-2', 'INV-X'], 'processing', 'admin-1');

    expect(results).toEqual([
      { number: 'INV-1', result: 'changed' },
      { number: 'INV-2', result: 'invalid_transition' },
      { number: 'INV-X', result: 'not_found' },
    ]);
    expect(repository.updateOrder).toHaveBeenCalledTimes(1);
    expect(repository.updateOrder).toHaveBeenCalledWith(tx, 'o1', { status: 'processing' });
    expect(audit.recordAudit).toHaveBeenCalledTimes(1);
  });

  it('stops on an unexpected failure', async () => {
    adminRepository.lockOrderByNumber.mockRejectedValue(new Error('connection lost'));

    await expect(changeOrdersStatus(['INV-1'], 'processing', 'admin-1')).rejects.toThrow(
      'connection lost',
    );
  });
});

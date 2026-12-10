import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getAdminOrder, listAdminOrders } from './orders.admin.service';

const adminRepository = vi.hoisted(() => ({ findAdminOrders: vi.fn() }));
const repository = vi.hoisted(() => ({ findOrderWithItemsByNumber: vi.fn() }));
const audit = vi.hoisted(() => ({ getAuditTrail: vi.fn() }));
vi.mock('./orders.admin.repository', () => adminRepository);
vi.mock('./orders.repository', () => repository);
vi.mock('@/modules/audit/audit.service', () => audit);

const row = (type: 'physical' | 'digital', quantity: number) => ({ type, quantity });

beforeEach(() => {
  adminRepository.findAdminOrders.mockReset();
  repository.findOrderWithItemsByNumber.mockReset();
});

describe('listAdminOrders', () => {
  it('reads from and to as whole Jakarta days', async () => {
    adminRepository.findAdminOrders.mockResolvedValue({ rows: [], total: 0 });

    await listAdminOrders({
      page: 2,
      pageSize: 10,
      from: '2026-12-01',
      to: '2026-12-10',
      sort: 'createdAt:desc',
    });

    expect(adminRepository.findAdminOrders).toHaveBeenCalledWith(
      {
        q: undefined,
        status: undefined,
        type: undefined,
        from: new Date('2026-11-30T17:00:00Z'),
        before: new Date('2026-12-10T17:00:00Z'),
      },
      'createdAt:desc',
      { skip: 10, take: 10 },
    );
  });

  it('says what each order holds and how many units', async () => {
    const order = {
      number: 'INV-20261210-0001',
      status: 'paid',
      createdAt: new Date('2026-12-10T03:00:00Z'),
      paidAt: null,
      userId: null,
      name: 'Ani',
      email: 'ani@example.com',
      total: 150_000n,
    };
    adminRepository.findAdminOrders.mockResolvedValue({
      rows: [
        { ...order, items: [row('physical', 2), row('digital', 1)] },
        { ...order, items: [row('digital', 1)] },
        { ...order, items: [row('physical', 1)] },
      ],
      total: 3,
    });

    const { rows, meta } = await listAdminOrders({ page: 1, pageSize: 20, sort: 'total:desc' });

    expect(rows.map((item) => [item.contents, item.itemCount])).toEqual([
      ['mixed', 3],
      ['digital', 1],
      ['physical', 1],
    ]);
    expect(rows[0]).toMatchObject({
      customer: { name: 'Ani', email: 'ani@example.com', isGuest: true },
      total: 150_000,
    });
    expect(meta).toEqual({ page: 1, pageSize: 20, total: 3, totalPages: 1 });
  });
});

describe('getAdminOrder', () => {
  it('throws NOT_FOUND for an unknown number', async () => {
    repository.findOrderWithItemsByNumber.mockResolvedValue(null);

    await expect(getAdminOrder('INV-19990101-0001')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

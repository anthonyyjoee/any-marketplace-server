import { beforeEach, describe, expect, it, vi } from 'vitest';

import * as repository from './stats.repository';
import { getDashboardStats } from './stats.service';

vi.mock('./stats.repository');

const mocked = vi.mocked(repository);

beforeEach(() => {
  vi.resetAllMocks();
  mocked.sumRevenueSince.mockResolvedValue({ orders: 0, sales: 0n, refunded: 0n });
  mocked.countOrdersByStatus.mockResolvedValue([]);
  mocked.findLowStock.mockResolvedValue({ rows: [], total: 0 });
});

describe('getDashboardStats', () => {
  it('counts revenue from midnight in Jakarta, today and 6 and 29 days back', async () => {
    mocked.sumRevenueSince.mockResolvedValueOnce({ orders: 2, sales: 300_000n, refunded: 50_000n });

    // 08:00 on 10 December in Jakarta.
    const stats = await getDashboardStats(new Date('2026-12-10T01:00:00Z'));

    expect(mocked.sumRevenueSince.mock.calls.map(([since]) => since.toISOString())).toEqual([
      '2026-12-09T17:00:00.000Z',
      '2026-12-03T17:00:00.000Z',
      '2026-11-10T17:00:00.000Z',
    ]);
    expect(stats.revenue.today).toEqual({
      since: '2026-12-09T17:00:00.000Z',
      orders: 2,
      sales: 300_000,
      refunded: 50_000,
      revenue: 250_000,
    });
    expect(stats.revenue.last30Days).toMatchObject({ orders: 0, revenue: 0 });
  });

  it('lists every order status, with zero for the ones no order is in', async () => {
    mocked.countOrdersByStatus.mockResolvedValue([{ status: 'paid', count: 3 }]);

    const { ordersByStatus } = await getDashboardStats();

    expect(ordersByStatus).toEqual({
      pending_payment: 0,
      paid: 3,
      processing: 0,
      shipped: 0,
      delivered: 0,
      completed: 0,
      cancelled: 0,
      refunded: 0,
    });
  });

  it('gives low-stock lines their name in both languages', async () => {
    mocked.findLowStock.mockResolvedValue({
      rows: [
        {
          productId: 'p1',
          nameId: 'Kopi',
          nameEn: 'Coffee',
          kind: 'stock',
          units: 2,
          skus: ['KOPI-1'],
        },
      ],
      total: 7,
    });

    const { lowStock } = await getDashboardStats();

    expect(mocked.findLowStock).toHaveBeenCalledWith(5, 20);
    expect(lowStock).toEqual({
      threshold: 5,
      total: 7,
      items: [
        {
          productId: 'p1',
          name: { id: 'Kopi', en: 'Coffee' },
          kind: 'stock',
          units: 2,
          skus: ['KOPI-1'],
        },
      ],
    });
  });
});

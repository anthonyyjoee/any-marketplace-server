import { toApiAmount } from '@/lib/money';
import { jakartaDaysAgo } from '@/lib/store-time';
import { ORDER_STATUSES } from '@/modules/orders/orders.constants';

import { LOW_STOCK_LIMIT, LOW_STOCK_THRESHOLD, REVENUE_PERIODS } from './stats.constants';
import type { RevenuePeriod } from './stats.constants';
import { countOrdersByStatus, findLowStock, sumRevenueSince } from './stats.repository';
import type { DashboardStats } from './stats.schemas';

async function revenueSince(since: Date): Promise<DashboardStats['revenue'][RevenuePeriod]> {
  const { orders, sales, refunded } = await sumRevenueSince(since);
  return {
    since: since.toISOString(),
    orders,
    sales: toApiAmount(sales),
    refunded: toApiAmount(refunded),
    revenue: toApiAmount(sales - refunded),
  };
}

/** What the admin overview shows (ADM-1). */
export async function getDashboardStats(now = new Date()): Promise<DashboardStats> {
  const periods = Object.entries(REVENUE_PERIODS) as [RevenuePeriod, number][];
  const [revenues, byStatus, lowStock] = await Promise.all([
    Promise.all(periods.map(([, daysAgo]) => revenueSince(jakartaDaysAgo(now, daysAgo)))),
    countOrdersByStatus(),
    findLowStock(LOW_STOCK_THRESHOLD, LOW_STOCK_LIMIT),
  ]);
  const counts = new Map(byStatus.map(({ status, count }) => [status, count]));
  return {
    revenue: Object.fromEntries(
      periods.map(([period], index) => [period, revenues[index]]),
    ) as DashboardStats['revenue'],
    ordersByStatus: Object.fromEntries(
      ORDER_STATUSES.map((status) => [status, counts.get(status) ?? 0]),
    ) as DashboardStats['ordersByStatus'],
    lowStock: {
      threshold: LOW_STOCK_THRESHOLD,
      total: lowStock.total,
      items: lowStock.rows.map(({ nameId, nameEn, ...row }) => ({
        ...row,
        name: { id: nameId, en: nameEn },
      })),
    },
  };
}

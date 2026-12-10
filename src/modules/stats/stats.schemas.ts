import { z } from 'zod';

import { localizedResponse } from '@/lib/localized';
import { ORDER_STATUSES } from '@/modules/orders/orders.constants';
import { bearerAuth, dataResponse, errorResponses, registry } from '@/openapi/registry';

import { LOW_STOCK_THRESHOLD, REVENUE_PERIODS } from './stats.constants';

const amount = z.number().int().describe('Whole rupiah');

const revenue = z.object({
  since: z.iso.datetime().describe('Start of the window: midnight in Jakarta'),
  orders: z.number().int().describe('Orders paid in the window'),
  sales: amount.describe('What those orders came to, shipping included'),
  refunded: amount.describe('What has been refunded on those orders so far'),
  revenue: amount.describe('Sales less refunds'),
});

export const dashboardStatsResponse = registry.register(
  'DashboardStats',
  z.object({
    revenue: z
      .object(
        Object.fromEntries(Object.keys(REVENUE_PERIODS).map((period) => [period, revenue])) as {
          [Period in keyof typeof REVENUE_PERIODS]: typeof revenue;
        },
      )
      .describe('`today`, and the last 7 and 30 days counting today'),
    ordersByStatus: z
      .record(z.enum(ORDER_STATUSES), z.number().int())
      .describe('How many orders are in each status now; every status is listed'),
    lowStock: z.object({
      threshold: z.number().int().describe('At or below this many units counts as low'),
      total: z.number().int().describe('Low-stock lines in all; `items` lists the lowest'),
      items: z.array(
        z.object({
          productId: z.uuid(),
          name: localizedResponse,
          kind: z
            .enum(['stock', 'license_keys'])
            .describe('`stock`: units on hand; `license_keys`: unsold keys'),
          units: z.number().int(),
          skus: z.array(z.string()).describe('Active variants that sell from this stock'),
        }),
      ),
    }),
  }),
);

export type DashboardStats = z.infer<typeof dashboardStatsResponse>;

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/stats',
  tags: ['Admin'],
  summary: 'Get dashboard stats',
  description:
    'Revenue for today and the last 7 and 30 days, orders by status, and stock running low ' +
    `(${LOW_STOCK_THRESHOLD} units or fewer). Revenue counts orders by the day they were paid.`,
  security: [{ [bearerAuth.name]: [] }],
  responses: {
    200: dataResponse('The dashboard stats', dashboardStatsResponse),
    ...errorResponses(401, 403),
  },
});

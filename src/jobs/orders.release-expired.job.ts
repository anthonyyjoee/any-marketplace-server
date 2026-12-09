import { z } from 'zod';

import { releaseExpiredOrders } from '@/modules/orders/orders.expiry.service';

import { defineJob } from './job';

/** Every minute: cancel orders left unpaid past their 30 minutes and give their stock back. */
export const releaseExpiredOrdersJob = defineJob({
  name: 'orders.release-expired',
  payload: z.object({}),
  cron: '* * * * *',
  async handler() {
    await releaseExpiredOrders();
  },
});

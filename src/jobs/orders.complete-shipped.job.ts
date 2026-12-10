import { z } from 'zod';

import { completeShippedOrders } from '@/modules/orders/orders.completion.service';

import { defineJob } from './job';

/** Every day at 03:00: complete orders that shipped more than a week ago. */
export const completeShippedOrdersJob = defineJob({
  name: 'orders.complete-shipped',
  payload: z.object({}),
  cron: '0 3 * * *',
  async handler() {
    await completeShippedOrders();
  },
});

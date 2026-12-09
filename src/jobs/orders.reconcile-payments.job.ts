import { z } from 'zod';

import { reconcilePendingPayments } from '@/modules/orders/orders.reconcile.service';

import { defineJob } from './job';

/** Every 5 minutes: ask the payment provider about payments whose callback hasn't come. */
export const reconcilePaymentsJob = defineJob({
  name: 'orders.reconcile-payments',
  payload: z.object({}),
  cron: '*/5 * * * *',
  async handler() {
    await reconcilePendingPayments();
  },
});

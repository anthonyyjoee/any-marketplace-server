import { z } from 'zod';

import { resetDemoData } from '@/modules/demo/demo.service';

import { defineJob } from './job';

/** Every night at 03:30, after the day's other jobs: put the live demo back (only with DEMO_RESET). */
export const resetDemoJob = defineJob({
  name: 'demo.reset',
  payload: z.object({}),
  cron: '30 3 * * *',
  async handler() {
    await resetDemoData();
  },
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { createBoss } from './boss';
import { defineJob } from './job';
import { startJobs, stopJobs } from './runner';

const WAIT_MS = 10_000;

describe('job runner', () => {
  const boss = createBoss();
  const received: number[] = [];
  const job = defineJob({
    name: 'tests.record',
    payload: z.object({ count: z.number() }),
    handler: ({ count }) => {
      received.push(count);
      return Promise.resolve();
    },
    cron: '0 3 * * *',
  });

  beforeAll(async () => {
    await startJobs(boss, [job]);
  });

  afterAll(async () => {
    await boss.unschedule(job.name);
    await boss.deleteQueue(job.name);
    await stopJobs(boss);
  });

  it('runs a job sent to its queue', async () => {
    await boss.send(job.name, { count: 7 });

    await expect.poll(() => received, { timeout: WAIT_MS, interval: 200 }).toContain(7);
  });

  it('keeps the schedule in Jakarta time', async () => {
    const [schedule] = await boss.getSchedules(job.name);

    expect(schedule).toMatchObject({ cron: '0 3 * * *', timezone: 'Asia/Jakarta' });
  });

  it('starts again over an existing queue and schedule', async () => {
    const again = createBoss();

    await expect(startJobs(again, [job])).resolves.toBeUndefined();

    await stopJobs(again);
  });
});

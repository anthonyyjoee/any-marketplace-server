import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import type { JobDefinition } from './job';
import { defineJob } from './job';
import type { JobBoss } from './runner';
import { runJob, startJobs, stopJobs } from './runner';

type Worker = (batch: { id: string; data: unknown }[]) => Promise<void>;

function fakeBoss(options: { queues?: string[]; schedules?: string[] } = {}) {
  const workers = new Map<string, Worker>();
  const boss = {
    start: vi.fn(),
    stop: vi.fn(),
    getQueue: vi.fn((name: string) => (options.queues?.includes(name) ? { name } : null)),
    createQueue: vi.fn(),
    updateQueue: vi.fn(),
    work: vi.fn((name: string, worker: Worker) => {
      workers.set(name, worker);
      return name;
    }),
    schedule: vi.fn(),
    unschedule: vi.fn(),
    getSchedules: vi.fn(() => (options.schedules ?? []).map((name) => ({ name, key: '' }))),
  };
  return { boss, asBoss: boss as unknown as JobBoss, workers };
}

function testJob(overrides: Partial<JobDefinition> = {}): JobDefinition {
  return defineJob({
    name: 'tests.count',
    payload: z.object({ count: z.number() }),
    handler: vi.fn(() => Promise.resolve()),
    ...overrides,
  });
}

describe('startJobs', () => {
  it('creates a missing queue with its retries and starts a worker', async () => {
    const { boss, asBoss } = fakeBoss();
    const job = testJob({ retry: { limit: 3, backoff: true } });

    await startJobs(asBoss, [job]);

    expect(boss.start).toHaveBeenCalled();
    expect(boss.createQueue).toHaveBeenCalledWith('tests.count', {
      retryLimit: 3,
      retryBackoff: true,
    });
    expect(boss.work).toHaveBeenCalledWith('tests.count', expect.any(Function));
  });

  it('updates the retries of a queue that already exists', async () => {
    const { boss, asBoss } = fakeBoss({ queues: ['tests.count'] });

    await startJobs(asBoss, [
      testJob({ retry: { limit: 5, backoff: false } }),
      testJob({ name: 'tests.plain' }),
    ]);

    expect(boss.createQueue).toHaveBeenCalledTimes(1);
    expect(boss.createQueue).toHaveBeenCalledWith('tests.plain', {});
    expect(boss.updateQueue).toHaveBeenCalledWith('tests.count', {
      retryLimit: 5,
      retryBackoff: false,
    });
  });

  it('schedules a cron job in Jakarta time and runs missed schedules once', async () => {
    const { boss, asBoss } = fakeBoss();

    await startJobs(asBoss, [testJob({ cron: '0 2 * * *' })]);

    expect(boss.schedule).toHaveBeenCalledWith(
      'tests.count',
      '0 2 * * *',
      {},
      { tz: 'Asia/Jakarta', missed: 'once' },
    );
  });

  it('removes schedules of jobs that are no longer scheduled', async () => {
    const { boss, asBoss } = fakeBoss({ schedules: ['tests.count', 'tests.removed'] });

    await startJobs(asBoss, [testJob({ cron: '0 2 * * *' })]);

    expect(boss.unschedule).toHaveBeenCalledTimes(1);
    expect(boss.unschedule).toHaveBeenCalledWith('tests.removed', '');
  });

  it('hands every job of a batch to the handler, with its id', async () => {
    const { asBoss, workers } = fakeBoss();
    const handler = vi.fn(() => Promise.resolve());
    await startJobs(asBoss, [testJob({ handler })]);

    await workers.get('tests.count')?.([
      { id: 'job-1', data: { count: 1 } },
      { id: 'job-2', data: { count: 2 } },
    ]);

    expect(handler).toHaveBeenCalledTimes(2);
    expect(handler).toHaveBeenLastCalledWith({ count: 2 }, { jobId: 'job-2' });
  });
});

describe('runJob', () => {
  it('fails a job whose payload is invalid without running the handler', async () => {
    const handler = vi.fn(() => Promise.resolve());

    await expect(runJob(testJob({ handler }), { count: 'one' }, 'job-1')).rejects.toThrow();

    expect(handler).not.toHaveBeenCalled();
  });

  it('fails the job when the handler throws, so pg-boss can retry it', async () => {
    const job = testJob({ handler: () => Promise.reject(new Error('provider down')) });

    await expect(runJob(job, { count: 1 }, 'job-1')).rejects.toThrow('provider down');
  });
});

describe('stopJobs', () => {
  it('lets running jobs finish before stopping', async () => {
    const { boss, asBoss } = fakeBoss();

    await stopJobs(asBoss);

    expect(boss.stop).toHaveBeenCalledWith({ graceful: true, timeout: 8_000 });
  });
});

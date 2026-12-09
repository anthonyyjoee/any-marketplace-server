import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { logger } from '@/lib/logger';

import { enqueue, setJobQueue } from './queue';

const job = { name: 'tests.count', payload: z.object({ count: z.number() }) };

afterEach(() => {
  setJobQueue(undefined);
  vi.restoreAllMocks();
});

describe('enqueue', () => {
  it('sends the checked payload to the job’s queue', async () => {
    const send = vi.fn(() => Promise.resolve('job-1'));
    setJobQueue({ send });

    await enqueue(job, { count: 2 });

    expect(send).toHaveBeenCalledWith('tests.count', { count: 2 }, {});
  });

  it('sends inside the given transaction', async () => {
    const send = vi.fn(() => Promise.resolve('job-1'));
    const tx = { $queryRawUnsafe: vi.fn(() => Promise.resolve([{ id: 'job-1' }])) };
    setJobQueue({ send });

    await enqueue(job, { count: 2 }, { tx: tx as never });

    const options = (send.mock.calls[0] as unknown[] | undefined)?.[2] as {
      db: { executeSql: (sql: string, values: unknown[]) => Promise<unknown> };
    };
    await options.db.executeSql('INSERT …', ['[]']);
    expect(tx.$queryRawUnsafe).toHaveBeenCalledWith('INSERT …', '[]');
  });

  it('refuses a payload its job would refuse', async () => {
    setJobQueue({ send: vi.fn() });

    await expect(enqueue(job, { count: 'two' } as never)).rejects.toThrow();
  });

  it('drops the job with a warning when no queue runs', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);

    await enqueue(job, { count: 2 });

    expect(warn).toHaveBeenCalledWith({ job: 'tests.count' }, 'no job queue: job not sent');
  });
});

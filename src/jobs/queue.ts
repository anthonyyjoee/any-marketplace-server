import { fromPrisma } from 'pg-boss';
import type { PgBoss } from 'pg-boss';
import type { z } from 'zod';

import type { Transaction } from '@/lib/db';
import { logger } from '@/lib/logger';

import type { JobDefinition } from './job';

/** The part of pg-boss that sends jobs, so tests can pass a fake. */
export type JobQueue = Pick<PgBoss, 'send'>;

let queue: JobQueue | undefined;

/** Sets the queue jobs are sent to: the running pg-boss, or a fake in tests. */
export function setJobQueue(jobQueue: JobQueue | undefined): void {
  queue = jobQueue;
}

/**
 * Sends a job to run in the background. Given the transaction that makes the change the job is
 * about, the job is saved with it: it exists if and only if the change does. Without a running
 * queue (scripts, tests that don't set one) the job is dropped with a warning.
 */
export async function enqueue<Payload extends z.ZodType>(
  job: Pick<JobDefinition<Payload>, 'name' | 'payload'>,
  payload: z.infer<Payload>,
  options: { tx?: Transaction } = {},
): Promise<void> {
  if (!queue) {
    logger.warn({ job: job.name }, 'no job queue: job not sent');
    return;
  }
  const data = job.payload.parse(payload) as object;
  await queue.send(job.name, data, options.tx ? { db: fromPrisma(options.tx) } : {});
}

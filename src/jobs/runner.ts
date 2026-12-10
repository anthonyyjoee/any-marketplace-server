import type { PgBoss } from 'pg-boss';

import { logger } from '@/lib/logger';
import { reportError } from '@/lib/monitoring';

import type { JobDefinition } from './job';
import { JOBS_STOP_TIMEOUT_MS, JOBS_TIME_ZONE } from './jobs.constants';

/** The parts of pg-boss the runner uses, so unit tests can pass a fake. */
export type JobBoss = Pick<
  PgBoss,
  | 'start'
  | 'stop'
  | 'getQueue'
  | 'createQueue'
  | 'updateQueue'
  | 'work'
  | 'schedule'
  | 'unschedule'
  | 'getSchedules'
>;

/** Starts pg-boss and a worker for every job, schedules the scheduled ones and drops old schedules. */
export async function startJobs(boss: JobBoss, jobs: readonly JobDefinition[]): Promise<void> {
  await boss.start();
  for (const job of jobs) {
    await registerJob(boss, job);
  }
  await removeStaleSchedules(boss, jobs);
  logger.info({ jobs: jobs.length }, 'jobs started');
}

/** Lets running jobs finish (up to a timeout), then stops pg-boss. */
export async function stopJobs(boss: JobBoss): Promise<void> {
  await boss.stop({ graceful: true, timeout: JOBS_STOP_TIMEOUT_MS });
}

async function registerJob(boss: JobBoss, job: JobDefinition): Promise<void> {
  const retry = job.retry ? { retryLimit: job.retry.limit, retryBackoff: job.retry.backoff } : {};
  if (!(await boss.getQueue(job.name))) {
    await boss.createQueue(job.name, retry);
  } else if (job.retry) {
    await boss.updateQueue(job.name, retry);
  }
  await boss.work(job.name, async (batch) => {
    for (const item of batch) {
      await runJob(job, item.data, item.id);
    }
  });
  if (job.cron) {
    // `once`: after downtime (Render's free plan sleeps), run a missed schedule once on waking.
    await boss.schedule(job.name, job.cron, {}, { tz: JOBS_TIME_ZONE, missed: 'once' });
  }
}

/** Runs one job; a thrown error fails it, and pg-boss retries it if its queue allows. */
export async function runJob(job: JobDefinition, data: unknown, jobId: string): Promise<void> {
  const startedAt = Date.now();
  try {
    await job.handler(job.payload.parse(data), { jobId });
  } catch (error) {
    logger.error({ err: error, job: job.name }, 'job failed');
    reportError(error, { job: job.name });
    throw error;
  }
  logger.info({ job: job.name, ms: Date.now() - startedAt }, 'job finished');
}

async function removeStaleSchedules(boss: JobBoss, jobs: readonly JobDefinition[]): Promise<void> {
  const scheduled = new Set(jobs.filter((job) => job.cron).map((job) => job.name));
  for (const schedule of await boss.getSchedules()) {
    if (!scheduled.has(schedule.name)) {
      await boss.unschedule(schedule.name, schedule.key);
    }
  }
}

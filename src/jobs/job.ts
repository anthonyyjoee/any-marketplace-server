import type { z } from 'zod';

/** About the job being run. */
export type JobContext = {
  /** pg-boss's id for the job, the same on every retry: an idempotency key for outside calls. */
  jobId: string;
};

/** A background job. How to add one: docs/how-to/add-background-job.md. */
export interface JobDefinition<Payload extends z.ZodType = z.ZodType> {
  /** `domain.action`; also the queue's name. */
  name: string;
  /** Checks each job's data before the handler sees it. */
  payload: Payload;
  /** Calls one service function. Must be safe to run twice for the same payload. */
  handler(payload: z.infer<Payload>, context: JobContext): Promise<void>;
  /** Cron expression in Asia/Jakarta time, for a job that runs on a schedule (payload `{}`). */
  cron?: string;
  /** Retries, for a job that calls an outside service. */
  retry?: { limit: number; backoff: boolean };
}

/** Declares a job with its payload type checked against its handler. */
export function defineJob<Payload extends z.ZodType>(
  job: JobDefinition<Payload>,
): JobDefinition<Payload> {
  return job;
}

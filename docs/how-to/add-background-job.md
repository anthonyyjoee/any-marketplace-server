# How to add a background job

Jobs run on pg-boss (stored in Postgres, schema `pgboss`). Examples: release expired stock reservations, complete shipped orders after 7 days, send emails, reconcile pending invoices with Xendit, daily database backup to R2.

1. Create `src/jobs/<domain>.<action>.job.ts` exporting the job from `defineJob` (`src/jobs/job.ts`):
   - `name` (for example `orders.complete-shipped`), which is also its queue's name,
   - `payload`, a zod schema for the job's data (`z.object({})` for a scheduled job),
   - `handler(payload, { jobId })` that calls a **service** function. No business logic in the job file. `jobId` is the same on every retry: pass it to outside services as an idempotency key.
2. Make the handler idempotent: running it twice must give the same result (check the current state before changing it).
3. Add it to the list in `src/jobs/index.ts`. On start-up the runner creates its queue and a worker, so:
   - one-off work: send it from the service that triggers it with `enqueue(job, payload, { tx })` (`src/jobs/queue.ts`). Pass the transaction of the change the job is about: the job is then saved if and only if the change is (no lost or phantom jobs);
   - scheduled work: set `cron` (for example `'0 2 * * *'`). It runs in Asia/Jakarta time, and a run missed while the API was down happens once when it's back. Removing `cron` removes the schedule.
4. Set `retry` (`{ limit, backoff }`) for anything that calls an outside service.
5. The runner logs each job's name and duration, and the error when it fails. Log counts from the service (`completed 12 orders`), never personal data.
6. Add a unit test for the service function the job calls.

Note: the API on Render's free plan sleeps without traffic. The keep-alive workflow keeps production awake from 06:00 to 24:00 in Jakarta and from 02:50 to 03:50 for the nightly jobs ([ADR 0006](../adr/0006-render-and-cloudflare-hosting.md)); schedule a daily job inside those hours, or add its time to `.github/workflows/keep-alive.yml`. Staging sleeps between uses. If a job is missed, it must catch up on the next run (query by time, not "since last run").

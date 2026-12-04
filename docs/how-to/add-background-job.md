# How to add a background job

Jobs run on pg-boss (stored in Postgres, schema `pgboss`). Examples: release expired stock reservations, complete shipped orders after 7 days, send emails, reconcile pending invoices with Xendit, daily database backup to R2.

1. Create `src/jobs/<domain>.<action>.job.ts` exporting:
   - `name` (for example `orders.complete-shipped`),
   - a zod schema for the payload,
   - `handler(payload)` that calls a **service** function. No business logic in the job file.
2. Make the handler idempotent: running it twice must give the same result (check the current state before changing it).
3. Register it in `src/jobs/index.ts`. First create its queue with `boss.createQueue(name)` (pg-boss 10 and later require it), then:
   - one-off work: `boss.send(name, payload)` from the service that triggers it;
   - scheduled work: `boss.schedule(name, '0 2 * * *', {}, { tz: 'Asia/Jakarta' })`.
4. Set `retryLimit` and `retryBackoff` for anything that calls an outside service.
5. Log start/finish with counts (`completed 12 orders`), never personal data.
6. Add a unit test for the service function the job calls.

Note: the API on Render's free plan sleeps without traffic. The keep-alive ping keeps scheduled jobs running; if a job is missed, it must catch up on the next run (query by time, not "since last run").

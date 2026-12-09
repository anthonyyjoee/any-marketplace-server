/** Postgres schema pg-boss keeps its tables in, beside the app's `public` schema. */
export const JOBS_SCHEMA = 'pgboss';

/** Schedules run on the store's clock, not the server's (UTC on Render). */
export const JOBS_TIME_ZONE = 'Asia/Jakarta';

/**
 * Connections pg-boss may hold. The API's Prisma pool shares the Supabase session pooler's small
 * connection limit, and jobs need few.
 */
export const JOBS_POOL_SIZE = 3;

/** How long shutdown waits for running jobs before stopping anyway. */
export const JOBS_STOP_TIMEOUT_MS = 8_000;

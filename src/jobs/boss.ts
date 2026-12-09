import { PgBoss } from 'pg-boss';

import { env } from '@/config/env';
import { logger } from '@/lib/logger';

import { JOBS_POOL_SIZE, JOBS_SCHEMA } from './jobs.constants';

/** pg-boss on the app's database; it creates and migrates its own schema on start. */
export function createBoss(): PgBoss {
  const boss = new PgBoss({
    connectionString: env.DATABASE_URL,
    schema: JOBS_SCHEMA,
    max: JOBS_POOL_SIZE,
    application_name: 'any-marketplace-jobs',
  });
  boss.on('error', (error) => logger.error({ err: error }, 'job runner error'));
  return boss;
}

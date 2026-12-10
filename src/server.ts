import { createApp } from '@/app';
import { env } from '@/config/env';
import { jobs } from '@/jobs';
import { createBoss } from '@/jobs/boss';
import { setJobQueue } from '@/jobs/queue';
import { startJobs, stopJobs } from '@/jobs/runner';
import { prisma } from '@/lib/db';
import { logger } from '@/lib/logger';
import { flushMonitoring, initMonitoring } from '@/lib/monitoring';

const SHUTDOWN_TIMEOUT_MS = 10_000;

// Imports above only define things; nothing has run that could fail unreported.
if (initMonitoring()) logger.info('error reporting on');

const boss = createBoss();
// Without the job runner, reservations never expire and payments aren't reconciled: don't serve.
await startJobs(boss, jobs);
setJobQueue(boss);

const server = createApp().listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, 'server listening');
});

function shutdown(signal: NodeJS.Signals): void {
  logger.info({ signal }, 'shutting down');
  server.close(() => {
    void stopJobs(boss)
      .catch((error: unknown) => logger.error({ err: error }, 'job runner did not stop cleanly'))
      .finally(() => prisma.$disconnect())
      .finally(() => flushMonitoring())
      .finally(() => process.exit(0));
  });
  // Don't hang forever on keep-alive connections.
  setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);

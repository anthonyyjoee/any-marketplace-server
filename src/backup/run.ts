import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { pino } from 'pino';

import { readBackupEnv } from '@/config/backup-env';

import { createS3Client, pgDump, runBackup, s3BackupStore } from './backup';

/** npm run backup: today's database backup into the backup bucket (docs/how-to/backups.md). */
// Not the API's logger: that one loads the API's variables, which the workflow doesn't have.
const logger = pino({ name: 'backup' });
const env = readBackupEnv();
const dir = await mkdtemp(join(tmpdir(), 'db-backup-'));

try {
  const { key, pruned } = await runBackup({
    dump: pgDump(env.PG_DUMP, env.BACKUP_DATABASE_URL),
    store: s3BackupStore(
      createS3Client({
        endpoint: env.BACKUP_STORAGE_ENDPOINT,
        region: env.BACKUP_STORAGE_REGION,
        accessKeyId: env.BACKUP_STORAGE_ACCESS_KEY_ID,
        secretAccessKey: env.BACKUP_STORAGE_SECRET_ACCESS_KEY,
      }),
      env.BACKUP_BUCKET,
    ),
    file: join(dir, 'backup.dump'),
    keepDays: env.BACKUP_KEEP_DAYS,
  });
  logger.info({ key, pruned }, 'database backed up');
} catch (error) {
  logger.error({ err: error }, 'database backup failed');
  process.exitCode = 1;
} finally {
  await rm(dir, { recursive: true, force: true });
}

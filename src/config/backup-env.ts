import { z } from 'zod';

/**
 * Variables only the database backup reads (`npm run backup`, run by the scheduled workflow).
 * The running API never loads them.
 */
const backupEnvSchema = z.object({
  /** A direct or session-pooler connection; pg_dump can't use the transaction pooler. */
  BACKUP_DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  BACKUP_STORAGE_ENDPOINT: z.url(),
  BACKUP_STORAGE_REGION: z.string().min(1).default('auto'),
  BACKUP_STORAGE_ACCESS_KEY_ID: z.string().min(1),
  BACKUP_STORAGE_SECRET_ACCESS_KEY: z.string().min(1),
  /** A private bucket for backups only. */
  BACKUP_BUCKET: z.string().min(1),
  /** Days of daily backups kept, today's included. */
  BACKUP_KEEP_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  /** pg_dump of the database's major version or newer. */
  PG_DUMP: z.string().min(1).default('pg_dump'),
});

export type BackupEnv = z.infer<typeof backupEnvSchema>;

export function parseBackupEnv(source: Record<string, string | undefined>): BackupEnv {
  const result = backupEnvSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid backup variables:\n${problems}`);
  }
  return result.data;
}

export function readBackupEnv(): BackupEnv {
  return parseBackupEnv(process.env);
}

import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';

import {
  DeleteObjectsCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

import { JOBS_TIME_ZONE } from '@/jobs/jobs.constants';

/*
 * A daily pg_dump of the database into a private bucket, keeping the last few days. One file a
 * day (`db/2026-12-11.dump`), so running it twice the same day replaces that day's backup.
 */

export const BACKUP_PREFIX = 'db/';
/** The app's tables, and Supabase Auth's accounts that its profiles point at. */
export const BACKUP_SCHEMAS = ['public', 'auth'] as const;

const BACKUP_KEY = /^db\/(\d{4}-\d{2}-\d{2})\.dump$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The store's calendar day (Asia/Jakarta) of a moment, as `YYYY-MM-DD`. */
export function storeDay(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: JOBS_TIME_ZONE }).format(at);
}

export function backupKey(day: string): string {
  return `${BACKUP_PREFIX}${day}.dump`;
}

/** Backups older than the last `keepDays` days (today's included); other keys are left alone. */
export function keysToPrune(keys: readonly string[], today: string, keepDays: number): string[] {
  const oldestKept = new Date(Date.parse(`${today}T00:00:00Z`) - (keepDays - 1) * DAY_MS)
    .toISOString()
    .slice(0, 10);
  return keys.filter((key) => {
    const day = BACKUP_KEY.exec(key)?.[1];
    return day !== undefined && day < oldestKept;
  });
}

export type BackupStore = {
  upload: (key: string, file: string) => Promise<void>;
  list: (prefix: string) => Promise<string[]>;
  remove: (keys: readonly string[]) => Promise<void>;
};

export type BackupDeps = {
  dump: (file: string) => Promise<void>;
  store: BackupStore;
  file: string;
  keepDays: number;
  now?: () => Date;
};

/** Dumps, uploads, then prunes; a failed dump or upload leaves the older backups in place. */
export async function runBackup({
  dump,
  store,
  file,
  keepDays,
  now = () => new Date(),
}: BackupDeps): Promise<{ key: string; pruned: string[] }> {
  const today = storeDay(now());
  const key = backupKey(today);
  await dump(file);
  await store.upload(key, file);
  const pruned = keysToPrune(await store.list(BACKUP_PREFIX), today, keepDays);
  if (pruned.length > 0) await store.remove(pruned);
  return { key, pruned };
}

/** Runs pg_dump into `file`, in its custom format (compressed, for pg_restore). */
export function pgDump(command: string, databaseUrl: string): (file: string) => Promise<void> {
  return (file) =>
    new Promise((resolve, reject) => {
      const args = [
        '--format=custom',
        '--no-owner',
        '--no-privileges',
        ...BACKUP_SCHEMAS.map((schema) => `--schema=${schema}`),
        `--file=${file}`,
        `--dbname=${databaseUrl}`,
      ];
      const child = spawn(command, args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let stderr = '';
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });
      child.on('error', reject);
      child.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`pg_dump exited with ${String(code)}: ${stderr.trim()}`));
      });
    });
}

type S3Like = Pick<S3Client, 'send'>;

/** The backup bucket through any S3-compatible API (R2 in production). */
export function s3BackupStore(client: S3Like, bucket: string): BackupStore {
  return {
    async upload(key, file) {
      const { size } = await stat(file);
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: createReadStream(file),
          ContentLength: size,
          ContentType: 'application/octet-stream',
        }),
      );
    },
    async list(prefix) {
      const keys: string[] = [];
      let token: string | undefined;
      do {
        const page = await client.send(
          new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }),
        );
        for (const item of page.Contents ?? []) if (item.Key) keys.push(item.Key);
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (token);
      return keys;
    },
    async remove(keys) {
      await client.send(
        new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
        }),
      );
    },
  };
}

export function createS3Client(config: {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}): S3Client {
  return new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
}

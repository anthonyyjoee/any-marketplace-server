import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { DeleteObjectsCommand, ListObjectsV2Command, PutObjectCommand } from '@aws-sdk/client-s3';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  backupKey,
  createS3Client,
  keysToPrune,
  pgDump,
  runBackup,
  s3BackupStore,
  storeDay,
} from './backup';
import type { BackupStore } from './backup';

let dir: string;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'backup-test-'));
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('backup days', () => {
  it('names a backup after the store’s day, which starts at 17:00 UTC', () => {
    expect(storeDay(new Date('2026-12-10T16:59:00Z'))).toBe('2026-12-10');
    expect(storeDay(new Date('2026-12-10T17:00:00Z'))).toBe('2026-12-11');
    expect(backupKey('2026-12-11')).toBe('db/2026-12-11.dump');
  });

  it('prunes backups older than the days kept, and nothing else', () => {
    const keys = [
      'db/2026-12-04.dump',
      'db/2026-12-05.dump',
      'db/2026-12-11.dump',
      'db/manual-before-migration.dump',
      'db/2025-01-01.txt',
    ];

    expect(keysToPrune(keys, '2026-12-11', 7)).toEqual(['db/2026-12-04.dump']);
    expect(keysToPrune(keys, '2026-12-11', 1)).toEqual([
      'db/2026-12-04.dump',
      'db/2026-12-05.dump',
    ]);
  });
});

describe('runBackup', () => {
  const fakeStore = (keys: string[]) => ({
    upload: vi.fn<BackupStore['upload']>(() => Promise.resolve()),
    list: vi.fn<BackupStore['list']>(() => Promise.resolve(keys)),
    remove: vi.fn<BackupStore['remove']>(() => Promise.resolve()),
  });

  it('dumps, uploads today’s backup, then prunes the old ones', async () => {
    const store = fakeStore(['db/2026-12-01.dump', 'db/2026-12-10.dump']);
    const dump = vi.fn(() => Promise.resolve());

    const result = await runBackup({
      dump,
      store,
      file: '/tmp/x.dump',
      keepDays: 7,
      now: () => new Date('2026-12-10T19:00:00Z'),
    });

    expect(dump).toHaveBeenCalledWith('/tmp/x.dump');
    expect(store.upload).toHaveBeenCalledWith('db/2026-12-11.dump', '/tmp/x.dump');
    expect(store.remove).toHaveBeenCalledWith(['db/2026-12-01.dump']);
    expect(result).toEqual({ key: 'db/2026-12-11.dump', pruned: ['db/2026-12-01.dump'] });
  });

  it('keeps the older backups when the dump fails', async () => {
    const store = fakeStore(['db/2026-12-01.dump']);

    await expect(
      runBackup({
        dump: () => Promise.reject(new Error('pg_dump exited with 1')),
        store,
        file: '/tmp/x.dump',
        keepDays: 7,
      }),
    ).rejects.toThrow('pg_dump exited with 1');
    expect(store.upload).not.toHaveBeenCalled();
    expect(store.remove).not.toHaveBeenCalled();
  });

  it('removes nothing when nothing is old enough', async () => {
    const store = fakeStore([]);
    await runBackup({ dump: () => Promise.resolve(), store, file: '/tmp/x.dump', keepDays: 7 });
    expect(store.remove).not.toHaveBeenCalled();
  });
});

describe('pgDump', () => {
  it('runs pg_dump in custom format for the app’s and Auth’s schemas', async () => {
    const fake = join(dir, 'fake-pg-dump.sh');
    await writeFile(
      fake,
      '#!/bin/sh\nfor a in "$@"; do case "$a" in --file=*) f="${a#--file=}";; esac; done\necho "$@" > "$f"\n',
    );
    await chmod(fake, 0o755);
    const file = join(dir, 'out.dump');

    await pgDump(fake, 'postgresql://u:p@db.example.test:5432/postgres')(file);

    expect(await readFile(file, 'utf8')).toBe(
      `--format=custom --no-owner --no-privileges --schema=public --schema=auth --file=${file} ` +
        '--dbname=postgresql://u:p@db.example.test:5432/postgres\n',
    );
  });

  it('fails with pg_dump’s message', async () => {
    const fake = join(dir, 'failing-pg-dump.sh');
    await writeFile(fake, '#!/bin/sh\necho "server version mismatch" >&2\nexit 1\n');
    await chmod(fake, 0o755);

    await expect(pgDump(fake, 'postgresql://x')(join(dir, 'none.dump'))).rejects.toThrow(
      'pg_dump exited with 1: server version mismatch',
    );
  });

  it('fails when pg_dump is not installed', async () => {
    await expect(pgDump(join(dir, 'missing'), 'postgresql://x')('f')).rejects.toThrow(/ENOENT/);
  });
});

describe('s3BackupStore', () => {
  it('uploads, lists every page and deletes in the backup bucket', async () => {
    const file = join(dir, 'upload.dump');
    await writeFile(file, 'dump-bytes');
    const send = vi.fn((command: unknown) => {
      if (command instanceof ListObjectsV2Command) {
        return Promise.resolve(
          command.input.ContinuationToken
            ? { Contents: [{ Key: 'db/2026-12-02.dump' }], IsTruncated: false }
            : {
                Contents: [{ Key: 'db/2026-12-01.dump' }, {}],
                IsTruncated: true,
                NextContinuationToken: 't',
              },
        );
      }
      return Promise.resolve({});
    });
    const store = s3BackupStore({ send } as never, 'backups');

    await store.upload('db/2026-12-11.dump', file);
    expect(await store.list('db/')).toEqual(['db/2026-12-01.dump', 'db/2026-12-02.dump']);
    await store.remove(['db/2026-12-01.dump']);

    const [put] = send.mock.calls[0] as [PutObjectCommand];
    expect(put).toBeInstanceOf(PutObjectCommand);
    expect(put.input).toMatchObject({
      Bucket: 'backups',
      Key: 'db/2026-12-11.dump',
      ContentLength: 10,
    });
    const [remove] = send.mock.calls[3] as [DeleteObjectsCommand];
    expect(remove).toBeInstanceOf(DeleteObjectsCommand);
    expect(remove.input.Delete?.Objects).toEqual([{ Key: 'db/2026-12-01.dump' }]);
  });

  it('builds a path-style client for R2', async () => {
    const client = createS3Client({
      endpoint: 'https://account.r2.cloudflarestorage.com',
      region: 'auto',
      accessKeyId: 'id',
      secretAccessKey: 'secret',
    });
    expect(client.config.forcePathStyle).toBe(true);
    expect(await client.config.region()).toBe('auto');
  });
});

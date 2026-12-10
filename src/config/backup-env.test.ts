import { describe, expect, it } from 'vitest';

import { parseBackupEnv } from './backup-env';

const valid = {
  BACKUP_DATABASE_URL: 'postgresql://postgres:pw@db.example.test:5432/postgres',
  BACKUP_STORAGE_ENDPOINT: 'https://account.r2.cloudflarestorage.com',
  BACKUP_STORAGE_ACCESS_KEY_ID: 'id',
  BACKUP_STORAGE_SECRET_ACCESS_KEY: 'secret',
  BACKUP_BUCKET: 'backups',
};

describe('parseBackupEnv', () => {
  it('fills in the region, days kept and pg_dump', () => {
    expect(parseBackupEnv(valid)).toMatchObject({
      BACKUP_STORAGE_REGION: 'auto',
      BACKUP_KEEP_DAYS: 7,
      PG_DUMP: 'pg_dump',
    });
  });

  it('names every missing or invalid variable, without their values', () => {
    expect(() =>
      parseBackupEnv({ ...valid, BACKUP_DATABASE_URL: 'mysql://x', BACKUP_BUCKET: undefined }),
    ).toThrow(/BACKUP_DATABASE_URL[\s\S]*BACKUP_BUCKET/);
  });
});

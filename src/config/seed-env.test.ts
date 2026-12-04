import { describe, expect, it } from 'vitest';

import { parseSeedEnv } from './seed-env';

const base = { SUPABASE_URL: 'http://127.0.0.1:54321', SUPABASE_SECRET_KEY: 'sb_secret_test' };

describe('parseSeedEnv', () => {
  it('accepts the Supabase variables without admin details', () => {
    expect(parseSeedEnv(base)).toEqual(base);
  });

  it('rejects a short admin password and a bad email together', () => {
    expect(() =>
      parseSeedEnv({ ...base, ADMIN_EMAIL: 'not-an-email', ADMIN_PASSWORD: 'short' }),
    ).toThrow(/ADMIN_EMAIL[\s\S]*ADMIN_PASSWORD/);
  });

  it('requires the secret key', () => {
    expect(() => parseSeedEnv({ SUPABASE_URL: base.SUPABASE_URL })).toThrow(/SUPABASE_SECRET_KEY/);
  });
});

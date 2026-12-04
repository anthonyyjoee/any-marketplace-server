import { describe, expect, it } from 'vitest';

import { parseSeedEnv, supabaseAdminConfig } from './seed-env';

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

  it('asks for the secret key only when accounts are created', () => {
    const seedEnv = parseSeedEnv({ SUPABASE_URL: base.SUPABASE_URL });

    expect(() => supabaseAdminConfig(seedEnv)).toThrow(/SUPABASE_SECRET_KEY/);
    expect(supabaseAdminConfig(parseSeedEnv(base))).toEqual({
      url: base.SUPABASE_URL,
      secretKey: base.SUPABASE_SECRET_KEY,
    });
  });
});

import { execFileSync } from 'node:child_process';

import { defineConfig } from 'vitest/config';

import baseConfig from './vitest.config';

type SupabaseStatus = {
  API_URL: string;
  DB_URL: string;
  PUBLISHABLE_KEY: string;
  SECRET_KEY: string;
  STORAGE_S3_URL: string;
  S3_PROTOCOL_ACCESS_KEY_ID: string;
  S3_PROTOCOL_ACCESS_KEY_SECRET: string;
  S3_PROTOCOL_REGION: string;
};

/** The running local stack's URLs and keys, so no key is written into the repo. */
function localSupabase(): Record<string, string> {
  let status: SupabaseStatus;
  try {
    const output = execFileSync('npx', ['supabase', 'status', '--output', 'json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    status = JSON.parse(output) as SupabaseStatus;
  } catch {
    throw new Error('The local Supabase stack is not running. Start it with `npm run db:start`.');
  }
  return {
    DATABASE_URL: status.DB_URL,
    SUPABASE_URL: status.API_URL,
    SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
    // Only test helpers use it, to create and delete users.
    SUPABASE_SECRET_KEY: status.SECRET_KEY,
    // Supabase Storage stands in for R2 (buckets from supabase/config.jsonc).
    STORAGE_ENDPOINT: status.STORAGE_S3_URL,
    STORAGE_REGION: status.S3_PROTOCOL_REGION,
    STORAGE_ACCESS_KEY_ID: status.S3_PROTOCOL_ACCESS_KEY_ID,
    STORAGE_SECRET_ACCESS_KEY: status.S3_PROTOCOL_ACCESS_KEY_SECRET,
    STORAGE_PUBLIC_URL: `${status.API_URL}/storage/v1/object/public/images`,
  };
}

/**
 * Integration tests: the real app against the local Supabase stack (`npm run db:start`), one file
 * at a time. Spread instead of mergeConfig, which would append to the unit test include list.
 */
export default defineConfig({
  ...baseConfig,
  test: {
    ...baseConfig.test,
    include: ['src/**/*.int.test.ts', 'prisma/**/*.int.test.ts'],
    exclude: [],
    env: { ...baseConfig.test?.env, ...localSupabase() },
    // Files share one database, so they must not run in parallel.
    fileParallelism: false,
    testTimeout: 15_000,
  },
});

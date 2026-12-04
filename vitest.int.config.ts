import { defineConfig } from 'vitest/config';

import baseConfig from './vitest.config';

/**
 * Integration tests: the real app against the local Supabase stack, one file at a time.
 * Spread instead of mergeConfig, which would append to the unit test include list.
 */
export default defineConfig({
  ...baseConfig,
  test: {
    ...baseConfig.test,
    include: ['src/**/*.int.test.ts', 'prisma/**/*.int.test.ts'],
    exclude: [],
    // Files share one database, so they must not run in parallel.
    fileParallelism: false,
    testTimeout: 15_000,
  },
});

import { existsSync } from 'node:fs';

import { defineConfig } from 'prisma/config';

// The Prisma CLI doesn't read .env by itself; the app gets it from `node --env-file`.
if (existsSync('.env')) process.loadEnvFile('.env');

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx --env-file-if-exists=.env prisma/seed.ts',
  },
  // Empty when unset, so `prisma generate` (which needs no database) also works in CI.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});

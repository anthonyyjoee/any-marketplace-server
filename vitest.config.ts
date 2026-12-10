import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@test': fileURLToPath(new URL('./test', import.meta.url)),
      // The demo data, shared by the seed scripts and the live demo's nightly reset.
      '@seed': fileURLToPath(new URL('./prisma/seed', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    include: ['src/**/*.test.ts', 'prisma/**/*.test.ts'],
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      CORS_ORIGINS: 'http://localhost:3000',
      // The local Supabase stack; only integration tests connect to it.
      DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
      SUPABASE_URL: 'http://127.0.0.1:54321',
      // Unit tests never call Supabase; integration tests use the local stack's real keys.
      SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_unit-tests',
      // Unit tests use the fake storage from test/fakes; integration tests use the local stack's.
      STORAGE_ENDPOINT: 'http://127.0.0.1:54321/storage/v1/s3',
      STORAGE_ACCESS_KEY_ID: 'unit-tests',
      STORAGE_SECRET_ACCESS_KEY: 'unit-tests',
      STORAGE_PUBLIC_URL: 'https://images.example.test',
      // 32 bytes, base64: "unit-tests-encryption-key-32byte". Not a real key.
      ENCRYPTION_KEY: 'dW5pdC10ZXN0cy1lbmNyeXB0aW9uLWtleS0zMmJ5dGU=',
    },
    exclude: ['**/*.int.test.ts', 'node_modules/**'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.test.ts',
        'src/server.ts',
        'src/openapi/generate.ts',
        'src/backup/run.ts',
        'src/generated/**',
        // Database queries and HTTP wiring are covered by the integration tests (`*.int.test.ts`),
        // which run against the local stack; unit coverage measures services, mappers and lib.
        'src/modules/*/*.repository.ts',
        'src/modules/*/*.controller.ts',
        'src/modules/*/*.routes.ts',
      ],
      reporter: ['text', 'lcov'],
      thresholds: { lines: 80, functions: 80, statements: 80, branches: 75 },
    },
  },
});

import { defineConfig } from 'tsdown';

/**
 * Production build: one ESM bundle of our code (with the `@/` paths and the generated Prisma
 * client resolved) in dist/. Packages from node_modules stay external and load at runtime.
 */
export default defineConfig({
  entry: ['src/server.ts'],
  format: 'esm',
  platform: 'node',
  target: 'node24',
  outDir: 'dist',
  // package.json has "type": "module", so .js is ESM; keeps the start command `node dist/server.js`.
  fixedExtension: false,
  clean: true,
  sourcemap: true,
  dts: false,
});

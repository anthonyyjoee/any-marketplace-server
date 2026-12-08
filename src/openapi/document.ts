import { glob } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';

import { allowNullReferences } from './nullable-refs';
import { registry } from './registry';

type OpenApiDocument = ReturnType<OpenApiGeneratorV31['generateDocument']>;

const SRC_DIR = join(import.meta.dirname, '..');

/**
 * Loads every `src/modules/<feature>/<feature>.schemas.ts` (each registers its routes) and builds
 * the OpenAPI 3.1 document, with nullable references that can be null. `info.version` is the API
 * version, not the package version, so a release does not change the spec.
 */
export async function buildOpenApiDocument(): Promise<OpenApiDocument> {
  for await (const file of glob('modules/*/*.schemas.ts', { cwd: SRC_DIR })) {
    await import(pathToFileURL(join(SRC_DIR, file)).href);
  }

  const document = new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'any-marketplace API',
      version: '1',
      description:
        'REST API of a bilingual one-seller store in Indonesia. Rules every endpoint follows: `docs/api-contract.md`.',
    },
    // Relative, so "Try it" on /docs calls the server that serves the page.
    servers: [{ url: '/', description: 'This server' }],
  });
  return allowNullReferences(document);
}

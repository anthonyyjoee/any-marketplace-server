import { z } from 'zod';

import { idParams } from '@/lib/id-params';
import { bearerAuth, dataResponse, errorResponses, registry } from '@/openapi/registry';

import {
  FILENAME_MAX_LENGTH,
  LICENSE_KEY_MAX_LENGTH,
  MAX_DIGITAL_FILES,
  MAX_KEYS_PER_IMPORT,
} from './products.constants';
import { adminProductResponse } from './products.schemas';

export const addFileBody = z
  .object({
    storageKey: z.string().describe('The `storageKey` that `POST /api/v1/admin/uploads` returned'),
    filename: z
      .string()
      .trim()
      .min(1)
      .max(FILENAME_MAX_LENGTH)
      // eslint-disable-next-line no-control-regex
      .regex(/^[^\\/\u0000-\u001f\u007f]+$/, 'A file name, without slashes')
      .describe('What buyers download it as, e.g. `Resep-Nusantara.pdf`'),
  })
  .strict();

export type AddFileInput = z.infer<typeof addFileBody>;

export const fileParams = idParams.extend({ fileId: z.uuid() });

export const importKeysBody = z
  .object({
    keys: z
      .array(z.string().trim().min(1).max(LICENSE_KEY_MAX_LENGTH))
      .min(1)
      .max(MAX_KEYS_PER_IMPORT)
      .describe('Keys already in a pool, or repeated, are skipped'),
  })
  .strict();

export type ImportKeysInput = z.infer<typeof importKeysBody>;

export const keyImportResponse = registry.register(
  'LicenseKeyImport',
  z.object({
    added: z.number().int(),
    skipped: z.number().int().describe('Repeated or already in a pool'),
    available: z.number().int().describe('Unused keys in the pool now'),
    low: z.boolean().describe('Fewer than 10 left'),
  }),
);

export type KeyImportResponse = z.infer<typeof keyImportResponse>;

const security = [{ [bearerAuth.name]: [] }];
const tags = ['Admin'];
const path = '/api/v1/admin/products/{id}';
const json = <T extends z.ZodType>(schema: T) => ({
  body: { content: { 'application/json': { schema } } },
});

registry.registerPath({
  method: 'post',
  path: `${path}/files`,
  tags,
  summary: 'Add an uploaded file to a digital product',
  description: `Products delivered as a file; at most ${MAX_DIGITAL_FILES}. Upload the file first.`,
  security,
  request: { params: idParams, ...json(addFileBody) },
  responses: {
    201: dataResponse('The product with the file', adminProductResponse),
    ...errorResponses(400, 401, 403, 404),
  },
});

registry.registerPath({
  method: 'delete',
  path: `${path}/files/{fileId}`,
  tags,
  summary: 'Remove a file from a digital product',
  description: 'Deletes it from storage too; buyers no longer get it.',
  security,
  request: { params: fileParams },
  responses: {
    204: { description: 'Removed' },
    ...errorResponses(400, 401, 403, 404),
  },
});

registry.registerPath({
  method: 'post',
  path: `${path}/license-keys`,
  tags,
  summary: "Import keys into a license-key product's pool",
  description: 'Keys are stored encrypted. Each unit sold takes one unused key.',
  security,
  request: { params: idParams, ...json(importKeysBody) },
  responses: {
    201: dataResponse('What was imported', keyImportResponse),
    ...errorResponses(400, 401, 403, 404),
  },
});

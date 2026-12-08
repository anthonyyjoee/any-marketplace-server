import { z } from 'zod';

import { bearerAuth, dataResponse, errorResponses, registry } from '@/openapi/registry';

import { MAX_DIGITAL_FILE_BYTES, MAX_IMAGE_BYTES, UPLOAD_KINDS } from './uploads.constants';

const MEBIBYTE = 1024 * 1024;

export const uploadBody = z.object({ kind: z.enum(UPLOAD_KINDS) }).strict();

export const uploadedImageResponse = registry.register(
  'UploadedImage',
  z.object({
    kind: z.literal('image'),
    id: z.uuid(),
    url: z
      .url()
      .describe('Base URL without a size: each width is at `<url>-<width>.webp` (API contract)'),
  }),
);

export const uploadedDigitalFileResponse = registry.register(
  'UploadedDigitalFile',
  z.object({
    kind: z.literal('digital-file'),
    storageKey: z.string().describe('Pass it when attaching the file to a product'),
    filename: z.string().describe('The name buyers download it as'),
    sizeBytes: z.number().int().nonnegative(),
    contentType: z.string(),
  }),
);

export const uploadResponse = z.discriminatedUnion('kind', [
  uploadedImageResponse,
  uploadedDigitalFileResponse,
]);

export type UploadResponse = z.infer<typeof uploadResponse>;

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/uploads',
  tags: ['Admin'],
  summary: 'Upload an image or a digital product file',
  description:
    `Images (JPEG, PNG, WebP, AVIF or HEIC, up to ${MAX_IMAGE_BYTES / MEBIBYTE} MiB and 40 ` +
    'megapixels) are stored publicly as WebP at 320, 640, 960 and 1280 px. Digital files (any ' +
    `type, up to ${MAX_DIGITAL_FILE_BYTES / MEBIBYTE} MiB) are stored privately and only ` +
    'downloaded through signed URLs.',
  security: [{ [bearerAuth.name]: [] }],
  request: {
    body: {
      content: {
        'multipart/form-data': {
          schema: uploadBody.extend({
            file: z.string().openapi({ type: 'string', format: 'binary' }),
          }),
        },
      },
    },
  },
  responses: {
    201: dataResponse('The stored file', uploadResponse),
    ...errorResponses(400, 401, 403, 413, 415),
  },
});

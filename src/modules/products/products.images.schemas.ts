import { z } from 'zod';

import { idParams } from '@/lib/id-params';
import { bearerAuth, dataResponse, errorResponses, registry } from '@/openapi/registry';

import { ALT_TEXT_MAX_LENGTH, MAX_IMAGES } from './products.constants';
import { adminProductResponse } from './products.schemas';

const altText = z.string().trim().max(ALT_TEXT_MAX_LENGTH);
const alt = z
  .object({ id: altText, en: altText })
  .strict()
  .describe('What the image shows, for screen readers; empty falls back to the product name');

export const addImageBody = z
  .object({
    uploadId: z.uuid().describe('The `id` that `POST /api/v1/admin/uploads` returned'),
    alt: alt.default({ id: '', en: '' }),
  })
  .strict();

export type AddImageInput = z.infer<typeof addImageBody>;

const imageOption = z
  .object({
    key: z.string().describe('An option key'),
    value: z.string().describe('Its value key'),
  })
  .strict()
  .nullable()
  .describe('Show this image when the buyer picks this value, e.g. roast `dark`; null for none');

export const updateImageBody = z
  .object({ alt, option: imageOption })
  .partial()
  .strict()
  .refine((body) => body.alt !== undefined || body.option !== undefined, {
    message: 'Send alt, option or both',
  });

export type UpdateImageInput = z.infer<typeof updateImageBody>;

export const reorderImagesBody = z
  .object({
    ids: z.array(z.uuid()).min(1).describe('Every image of the product, the main one first'),
  })
  .strict();

export type ReorderImagesInput = z.infer<typeof reorderImagesBody>;

export const imageParams = idParams.extend({ imageId: z.uuid() });

const security = [{ [bearerAuth.name]: [] }];
const tags = ['Admin'];
const path = '/api/v1/admin/products/{id}/images';
const json = <T extends z.ZodType>(schema: T) => ({
  body: { content: { 'application/json': { schema } } },
});

registry.registerPath({
  method: 'post',
  path,
  tags,
  summary: 'Add an uploaded image to a product',
  description: `Upload the image first. It goes last; a product has at most ${MAX_IMAGES} images.`,
  security,
  request: { params: idParams, ...json(addImageBody) },
  responses: {
    201: dataResponse('The product with the image', adminProductResponse),
    ...errorResponses(400, 401, 403, 404),
  },
});

registry.registerPath({
  method: 'put',
  path: `${path}/order`,
  tags,
  summary: "Reorder a product's images",
  security,
  request: { params: idParams, ...json(reorderImagesBody) },
  responses: {
    200: dataResponse('The product', adminProductResponse),
    ...errorResponses(400, 401, 403, 404),
  },
});

registry.registerPath({
  method: 'patch',
  path: `${path}/{imageId}`,
  tags,
  summary: "Change an image's alt text or the option value it shows",
  description:
    'The option value must be one of the product’s. Removing that value from the options ' +
    'unlinks the image.',
  security,
  request: { params: imageParams, ...json(updateImageBody) },
  responses: {
    200: dataResponse('The product', adminProductResponse),
    ...errorResponses(400, 401, 403, 404),
  },
});

registry.registerPath({
  method: 'delete',
  path: `${path}/{imageId}`,
  tags,
  summary: 'Remove an image from a product',
  description: 'The uploaded files stay in storage; another product may show the same image.',
  security,
  request: { params: imageParams },
  responses: {
    204: { description: 'Removed' },
    ...errorResponses(400, 401, 403, 404),
  },
});

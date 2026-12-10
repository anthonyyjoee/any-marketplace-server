import { z } from 'zod';

import { idParams } from '@/lib/id-params';
import { bearerAuth, dataResponse, errorResponses, registry } from '@/openapi/registry';

import { BULK_PRODUCTS_MAX } from './products.constants';
import { adminProductResponse } from './products.schemas';

const security = [{ [bearerAuth.name]: [] }];

export const archiveProductsBody = registry.register(
  'ArchiveProductsRequest',
  z
    .object({
      ids: z
        .array(z.uuid())
        .min(1)
        .max(BULK_PRODUCTS_MAX)
        .refine((ids) => new Set(ids).size === ids.length, 'Each product once')
        .describe(`Up to ${BULK_PRODUCTS_MAX} product ids`),
    })
    .strict(),
);

export const archiveProductsResponse = registry.register(
  'ArchiveProductsResult',
  z.object({
    results: z.array(
      z.object({
        id: z.uuid(),
        result: z.enum(['archived', 'already_archived', 'not_found']),
      }),
    ),
  }),
);
const tags = ['Admin'];
const path = '/api/v1/admin/products/{id}';

registry.registerPath({
  method: 'post',
  path: `${path}/archive`,
  tags,
  summary: 'Archive a product',
  description:
    'Hides it from the store and from the product list unless `status=archived` is asked for. ' +
    'Setting its status to draft or active (`PATCH`) brings it back.',
  security,
  request: { params: idParams },
  responses: {
    200: dataResponse('The archived product', adminProductResponse),
    ...errorResponses(400, 401, 403, 404),
  },
});

registry.registerPath({
  method: 'post',
  path: `${path}/duplicate`,
  tags,
  summary: 'Duplicate a product',
  description:
    'A draft copy with its options, variants and images: names end in "(salinan)" and ' +
    '"(copy)", slugs and SKUs get a copy suffix, and stock starts at 0. Files and license keys ' +
    'stay with the original.',
  security,
  request: { params: idParams },
  responses: {
    201: dataResponse('The copy', adminProductResponse),
    ...errorResponses(400, 401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/products/archive',
  tags,
  summary: 'Archive several products',
  description:
    'Archives each product given, on its own: one that is missing or already archived is ' +
    'reported and the rest still go. The results follow the order of `ids`.',
  security,
  request: { body: { content: { 'application/json': { schema: archiveProductsBody } } } },
  responses: {
    200: dataResponse('What happened to each product', archiveProductsResponse),
    ...errorResponses(400, 401, 403),
  },
});

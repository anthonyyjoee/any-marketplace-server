import { z } from 'zod';

import { idParams } from '@/lib/id-params';
import { bearerAuth, dataResponse, errorResponses, registry } from '@/openapi/registry';

import { MAX_DIMENSION_CM, MAX_STOCK, MAX_VARIANTS, MAX_WEIGHT_G } from './products.constants';
import { adminProductResponse, price, sku } from './products.schemas';

const centimetres = z.number().int().positive().max(MAX_DIMENSION_CM).nullable();
const stock = z.number().int().min(0).max(MAX_STOCK);

const variantChange = z
  .object({
    id: z.uuid().describe('A variant of this product'),
    sku: sku.optional(),
    weightG: z.number().int().positive().max(MAX_WEIGHT_G).optional(),
    lengthCm: centimetres.optional(),
    widthCm: centimetres.optional(),
    heightCm: centimetres.optional(),
    isActive: z.boolean().optional(),
    price: price.optional().describe('With `compareAtPrice`'),
    compareAtPrice: price.nullable().optional().describe('With `price`; above it, or null'),
    stock: stock.optional().describe('Physical products only; with `expectedStock`'),
    expectedStock: stock
      .optional()
      .describe('The stock the admin saw; if a checkout changed it since, nothing is saved'),
  })
  .strict()
  .refine((change) => (change.price === undefined) === (change.compareAtPrice === undefined), {
    path: ['compareAtPrice'],
    message: 'Send price and compareAtPrice together',
  })
  .refine((change) => (change.stock === undefined) === (change.expectedStock === undefined), {
    path: ['expectedStock'],
    message: 'Send stock and expectedStock together',
  });

export type VariantChange = z.infer<typeof variantChange>;

export const saveVariantsBody = z
  .object({
    variants: z
      .array(variantChange)
      .min(1)
      .max(MAX_VARIANTS)
      .refine(
        (changes) => new Set(changes.map(({ id }) => id)).size === changes.length,
        'Each variant once',
      )
      .describe('Only the fields that change; variants left out stay as they are'),
  })
  .strict();

export type SaveVariantsInput = z.infer<typeof saveVariantsBody>;

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/products/{id}/variants',
  tags: ['Admin'],
  summary: 'Save many variants at once',
  description:
    'Changes the SKU, weight, size, switch, price and stock of several variants in one ' +
    'transaction: all of it is saved, or none. Price and stock changes are audited like their ' +
    'own endpoints. Refused with `STOCK_CHANGED` (409, `details.variants` = `[{ id, stock }]` ' +
    'for each variant whose stock is no longer `expectedStock`). Digital products have no ' +
    'stock, weight or size; their weight and size are ignored.',
  security: [{ [bearerAuth.name]: [] }],
  request: {
    params: idParams,
    body: { content: { 'application/json': { schema: saveVariantsBody } } },
  },
  responses: {
    200: dataResponse('The product', adminProductResponse),
    ...errorResponses(400, 401, 403, 404, 409),
  },
});

import { z } from 'zod';

import { bearerAuth, dataResponse, errorResponses, registry } from '@/openapi/registry';

import { MAX_STOCK } from './products.constants';
import { adminProductResponse, price } from './products.schemas';
import { variantParams } from './products.variants.schemas';

export const setPriceBody = z
  .object({
    price,
    compareAtPrice: price.nullable().describe('Shown struck through; above price, or null'),
  })
  .strict();

export type SetPriceInput = z.infer<typeof setPriceBody>;

const stock = z.number().int().min(0).max(MAX_STOCK);

export const setStockBody = z
  .object({
    stock,
    expectedStock: stock.describe(
      'The stock the admin saw. If a checkout changed it since, nothing is saved (`STOCK_CHANGED`).',
    ),
  })
  .strict();

export type SetStockInput = z.infer<typeof setStockBody>;

const security = [{ [bearerAuth.name]: [] }];
const tags = ['Admin'];
const path = '/api/v1/admin/products/{id}/variants/{variantId}';
const json = <T extends z.ZodType>(schema: T) => ({
  body: { content: { 'application/json': { schema } } },
});

registry.registerPath({
  method: 'put',
  path: `${path}/price`,
  tags,
  summary: "Set a variant's price",
  description: 'The audit log records who changed it, when, and the old and new prices.',
  security,
  request: { params: variantParams, ...json(setPriceBody) },
  responses: {
    200: dataResponse('The product', adminProductResponse),
    ...errorResponses(400, 401, 403, 404),
  },
});

registry.registerPath({
  method: 'put',
  path: `${path}/stock`,
  tags,
  summary: "Set a variant's stock",
  description:
    'Physical products only. Refused with `STOCK_CHANGED` (409, `details.stock` = the current ' +
    'stock) when it is no longer `expectedStock`. The audit log records who changed it, when, ' +
    'and the old and new stock.',
  security,
  request: { params: variantParams, ...json(setStockBody) },
  responses: {
    200: dataResponse('The product', adminProductResponse),
    ...errorResponses(400, 401, 403, 404, 409),
  },
});

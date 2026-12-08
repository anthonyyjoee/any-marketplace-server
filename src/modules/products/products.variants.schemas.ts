import { z } from 'zod';

import { idParams } from '@/lib/id-params';
import { localizedText } from '@/lib/localized';
import { bearerAuth, dataResponse, errorResponses, registry } from '@/openapi/registry';

import {
  MAX_DIMENSION_CM,
  MAX_OPTION_VALUES,
  MAX_OPTIONS,
  MAX_VARIANTS,
  MAX_WEIGHT_G,
  OPTION_NAME_MAX_LENGTH,
} from './products.constants';
import { adminProductResponse, sku } from './products.schemas';

/** Names every JavaScript object already has; as keys they would be easy to mishandle. */
const RESERVED_KEYS = new Set(['constructor', 'prototype']);

const optionKey = z
  .string()
  .trim()
  .toLowerCase()
  .max(OPTION_NAME_MAX_LENGTH)
  .regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/, 'Use lowercase letters, digits, - and _, e.g. 500g')
  .refine((key) => !RESERVED_KEYS.has(key), 'This key is reserved; choose another');

function hasUniqueKeys(items: { key: string }[]): boolean {
  return new Set(items.map(({ key }) => key)).size === items.length;
}

const optionInput = z
  .object({
    key: optionKey.describe('Stays the same across languages, e.g. size'),
    name: localizedText(OPTION_NAME_MAX_LENGTH),
    values: z
      .array(z.object({ key: optionKey, label: localizedText(OPTION_NAME_MAX_LENGTH) }).strict())
      .min(1)
      .max(MAX_OPTION_VALUES)
      .refine(hasUniqueKeys, 'Each value needs its own key'),
  })
  .strict();

export const setOptionsBody = z
  .object({
    options: z
      .array(optionInput)
      .max(MAX_OPTIONS)
      .refine(hasUniqueKeys, 'Each option needs its own key')
      .refine(
        (options) =>
          options.reduce((count, { values }) => count * values.length, 1) <= MAX_VARIANTS,
        `At most ${MAX_VARIANTS} combinations of values`,
      )
      .describe('Empty for a product without options'),
  })
  .strict();

export type SetOptionsInput = z.infer<typeof setOptionsBody>;

const centimetres = z.number().int().positive().max(MAX_DIMENSION_CM).nullable();

export const updateVariantBody = z
  .object({
    sku,
    weightG: z.number().int().positive().max(MAX_WEIGHT_G),
    lengthCm: centimetres,
    widthCm: centimetres,
    heightCm: centimetres,
    isActive: z.boolean().describe('Switched-off variants stay listed but cannot be bought'),
  })
  .partial()
  .strict();

export type UpdateVariantInput = z.infer<typeof updateVariantBody>;

export const variantParams = idParams.extend({ variantId: z.uuid() });

const security = [{ [bearerAuth.name]: [] }];
const tags = ['Admin'];
const json = <T extends z.ZodType>(schema: T) => ({
  body: { content: { 'application/json': { schema } } },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/products/{id}/options',
  tags,
  summary: "Set a product's options and generate its variants",
  description:
    `Up to ${MAX_OPTIONS} options and ${MAX_VARIANTS} combinations; every combination becomes a ` +
    'variant. Keys identify options and values, so rename them by changing labels. Existing ' +
    'variants keep their SKU, price, stock and switch when their combination remains; new ones ' +
    'copy the price, weight and size of the closest variant, with no stock. Variants whose ' +
    'combination is gone are deleted, or switched off when an order refers to them.',
  security,
  request: { params: idParams, ...json(setOptionsBody) },
  responses: {
    200: dataResponse('The product with its new variants', adminProductResponse),
    ...errorResponses(400, 401, 403, 404),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/admin/products/{id}/variants/{variantId}',
  tags,
  summary: 'Edit a variant',
  description:
    'Price, compare-at price and stock have their own endpoints, which keep an audit log. ' +
    'Digital products have no weight or size, so those fields are ignored for them.',
  security,
  request: { params: variantParams, ...json(updateVariantBody) },
  responses: {
    200: dataResponse('The product', adminProductResponse),
    ...errorResponses(400, 401, 403, 404, 409),
  },
});

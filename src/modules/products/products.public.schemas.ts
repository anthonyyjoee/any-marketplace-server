import { z } from 'zod';

import { localeQuery } from '@/lib/localized';
import { paginationQuery } from '@/lib/pagination';
import { pageResponse, errorResponses, registry } from '@/openapi/registry';

import {
  MAX_PRODUCT_IDS,
  PRODUCT_TYPES,
  PUBLIC_PRODUCT_SORTS,
  SEARCH_MAX_LENGTH,
} from './products.constants';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const UUID_LIST = new RegExp(`^${UUID}(,${UUID}){0,${MAX_PRODUCT_IDS - 1}}$`);

export const publicProductsQuery = paginationQuery.extend({
  ...localeQuery.shape,
  categoryId: z.uuid().optional().describe('Includes its subcategories'),
  q: z
    .string()
    .trim()
    .min(1)
    .max(SEARCH_MAX_LENGTH)
    .optional()
    .describe('Name, in either language'),
  ids: z
    .string()
    .toLowerCase()
    .regex(UUID_LIST, `Up to ${MAX_PRODUCT_IDS} product ids, comma-separated`)
    .optional()
    .describe('Only these products, e.g. the featured ones'),
  sort: z.enum(PUBLIC_PRODUCT_SORTS).default('createdAt:desc'),
});

export type PublicProductsQuery = z.infer<typeof publicProductsQuery>;

export const storeImageResponse = registry.register(
  'StoreImage',
  z.object({
    url: z.url().describe('Base URL (API contract)'),
    alt: z.string().describe("Falls back to the product's name"),
  }),
);

export const publicProductListItem = registry.register(
  'ProductListItem',
  z.object({
    id: z.uuid(),
    type: z.enum(PRODUCT_TYPES),
    slug: z.string().describe('URL segment in the requested language'),
    name: z.string(),
    categoryId: z.uuid().nullable(),
    image: storeImageResponse.nullable().describe('The main image'),
    price: z.number().int().describe('Lowest price among the variants on sale'),
    priceMax: z.number().int().describe('Highest; the same as price when every variant costs it'),
    compareAtPrice: z
      .number()
      .int()
      .nullable()
      .describe('The lowest-priced variant’s price before discount'),
    soldOut: z.boolean().describe('No variant can be bought right now'),
  }),
);

export type PublicProductListItem = z.infer<typeof publicProductListItem>;

registry.registerPath({
  method: 'get',
  path: '/api/v1/products',
  tags: ['Catalog'],
  summary: 'List products in the store',
  description:
    'Active products with at least one variant on sale. Sorted newest first or by lowest price.',
  request: { query: publicProductsQuery },
  responses: {
    200: pageResponse('A page of products', publicProductListItem),
    ...errorResponses(400),
  },
});

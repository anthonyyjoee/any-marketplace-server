import { z } from 'zod';

import { localeQuery, localizedResponse } from '@/lib/localized';
import { paginationQuery } from '@/lib/pagination';
import { slug } from '@/lib/slug';
import { dataResponse, errorResponses, pageResponse, registry } from '@/openapi/registry';

import {
  DIGITAL_DELIVERIES,
  MAX_PRODUCT_IDS,
  PRODUCT_TYPES,
  PUBLIC_PRODUCT_SORTS,
  SEARCH_MAX_LENGTH,
} from './products.constants';
import { imageOptionResponse } from './products.schemas';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const UUID_LIST = new RegExp(`^${UUID}(,${UUID}){0,${MAX_PRODUCT_IDS - 1}}$`);

// ── Inputs ──────────────────────────────────────────────────────────────────────────────────────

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

export const publicProductParams = z.object({ slug: slug.describe('In either language') });
export const publicProductQuery = localeQuery;

// ── Responses ───────────────────────────────────────────────────────────────────────────────────

export const storeImageResponse = registry.register(
  'StoreImage',
  z.object({
    url: z.url().describe('Base URL (API contract)'),
    alt: z.string().describe("Falls back to the product's name"),
  }),
);

export const storeGalleryImageResponse = registry.register(
  'StoreGalleryImage',
  z.object({
    url: z.url().describe('Base URL (API contract)'),
    alt: z.string().describe("Falls back to the product's name"),
    option: imageOptionResponse,
  }),
);

/** What a list item and a product page both show about price and stock. */
const priceSummary = {
  price: z.number().int().describe('Lowest price among the variants on sale'),
  priceMax: z.number().int().describe('Highest; the same as price when every variant costs it'),
  compareAtPrice: z
    .number()
    .int()
    .nullable()
    .describe('The lowest-priced variant’s price before discount'),
  soldOut: z.boolean().describe('No variant can be bought right now'),
};

export const publicProductListItem = registry.register(
  'ProductListItem',
  z.object({
    id: z.uuid(),
    type: z.enum(PRODUCT_TYPES),
    slug: z.string().describe('URL segment in the requested language'),
    name: z.string(),
    categoryId: z.uuid().nullable(),
    image: storeImageResponse.nullable().describe('The main image'),
    ...priceSummary,
  }),
);

export type PublicProductListItem = z.infer<typeof publicProductListItem>;

const storeOptionResponse = registry.register(
  'StoreOption',
  z.object({
    key: z.string(),
    name: z.string(),
    values: z
      .array(z.object({ key: z.string(), label: z.string() }))
      .describe('Only the values some variant on sale has'),
  }),
);

const storeVariantResponse = registry.register(
  'StoreVariant',
  z.object({
    id: z.uuid(),
    optionValues: z
      .record(z.string(), z.string())
      .describe('Option key → value key; `{}` without options'),
    price: z.number().int(),
    compareAtPrice: z.number().int().nullable(),
    soldOut: z.boolean().describe('Can’t be added to the cart'),
  }),
);

export const publicProductResponse = registry.register(
  'Product',
  z.object({
    id: z.uuid(),
    type: z.enum(PRODUCT_TYPES),
    digitalDelivery: z.enum(DIGITAL_DELIVERIES).nullable().describe('null for physical products'),
    categoryId: z.uuid().nullable(),
    slug: z
      .string()
      .describe(
        'URL segment in the requested language; redirect to it when the request used another',
      ),
    slugs: localizedResponse.describe('Both languages’ slugs, for hreflang links'),
    name: z.string(),
    description: z.string(),
    seo: z
      .object({ title: z.string().nullable(), description: z.string().nullable() })
      .describe('Set by the admin; null means use the name or the description'),
    images: z
      .array(storeGalleryImageResponse)
      .describe('In gallery order; show the first with `option` when the buyer picks that value'),
    options: z.array(storeOptionResponse),
    variants: z.array(storeVariantResponse).describe('The variants on sale'),
    ...priceSummary,
  }),
);

export type PublicProductResponse = z.infer<typeof publicProductResponse>;

// ── Paths ───────────────────────────────────────────────────────────────────────────────────────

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

registry.registerPath({
  method: 'get',
  path: '/api/v1/products/{slug}',
  tags: ['Catalog'],
  summary: 'Get a product by its slug',
  description:
    'An active product with at least one variant on sale. Either language’s slug finds it; when ' +
    'both match different products, the requested language’s slug wins.',
  request: { params: publicProductParams, query: publicProductQuery },
  responses: {
    200: dataResponse('The product', publicProductResponse),
    ...errorResponses(400, 404),
  },
});

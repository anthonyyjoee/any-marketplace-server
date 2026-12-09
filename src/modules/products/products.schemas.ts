import { z } from 'zod';

import { idParams } from '@/lib/id-params';
import { localizedResponse, localizedText } from '@/lib/localized';
import { paginationQuery } from '@/lib/pagination';
import { localizedSlug } from '@/lib/slug';
import {
  bearerAuth,
  dataResponse,
  errorResponses,
  pageResponse,
  registry,
} from '@/openapi/registry';

import {
  ADMIN_PRODUCT_SORTS,
  DIGITAL_DELIVERIES,
  EDITABLE_STATUSES,
  MAX_DIMENSION_CM,
  MAX_PRICE,
  MAX_STOCK,
  MAX_VARIANTS,
  MAX_WEIGHT_G,
  PRODUCT_DESCRIPTION_MAX_LENGTH,
  PRODUCT_NAME_MAX_LENGTH,
  PRODUCT_TYPES,
  SEARCH_MAX_LENGTH,
  SEO_DESCRIPTION_MAX_LENGTH,
  SEO_TITLE_MAX_LENGTH,
  SKU_MAX_LENGTH,
} from './products.constants';
import { optionsInput, variantsMatchOptions } from './products.options.schemas';

const PRODUCT_STATUSES = ['draft', 'active', 'archived'] as const;

// ── Inputs ──────────────────────────────────────────────────────────────────────────────────────

/** Optional text in both languages; empty means "not set" (null). */
function optionalLocalized(maxLength: number) {
  const text = z
    .string()
    .trim()
    .max(maxLength)
    .nullable()
    .transform((value) => value || null);
  return z.object({ id: text, en: text }).strict();
}

const noSeo = { id: null, en: null };
const seoInput = z
  .object({
    title: optionalLocalized(SEO_TITLE_MAX_LENGTH).default(noSeo),
    description: optionalLocalized(SEO_DESCRIPTION_MAX_LENGTH).default(noSeo),
  })
  .strict();

const description = z
  .object({
    id: z.string().trim().max(PRODUCT_DESCRIPTION_MAX_LENGTH),
    en: z.string().trim().max(PRODUCT_DESCRIPTION_MAX_LENGTH),
  })
  .strict();

export const sku = z
  .string()
  .trim()
  .toUpperCase()
  .max(SKU_MAX_LENGTH)
  .regex(/^[A-Z0-9][A-Z0-9._-]*$/, 'Use letters, digits, dots, dashes and underscores');

export const price = z.number().int().min(0).max(MAX_PRICE).describe('Whole rupiah');
const centimetres = z.number().int().positive().max(MAX_DIMENSION_CM).nullable().default(null);

export const variantInput = z
  .object({
    sku,
    price,
    compareAtPrice: price.nullable().default(null).describe('Shown struck through; above price'),
    stock: z.number().int().min(0).max(MAX_STOCK),
    weightG: z
      .number()
      .int()
      .positive()
      .max(MAX_WEIGHT_G)
      .nullable()
      .default(null)
      .describe('Grams; required for physical products'),
    lengthCm: centimetres,
    widthCm: centimetres,
    heightCm: centimetres,
  })
  .strict();

export type VariantInput = z.infer<typeof variantInput>;

const name = localizedText(PRODUCT_NAME_MAX_LENGTH);

export const createProductBody = z
  .object({
    type: z.enum(PRODUCT_TYPES),
    digitalDelivery: z
      .enum(DIGITAL_DELIVERIES)
      .nullable()
      .default(null)
      .describe('Required for digital products, null for physical ones'),
    categoryId: z.uuid().nullable().default(null),
    status: z.enum(EDITABLE_STATUSES).default('draft'),
    name,
    slug: localizedSlug,
    description: description.default({ id: '', en: '' }),
    seo: seoInput.default({ title: noSeo, description: noSeo }),
    variant: variantInput
      .optional()
      .describe('The only variant of a product without options; options can be added later'),
    options: optionsInput
      .default([])
      .describe('Sizes, grinds…: every combination of their values is a variant'),
    variants: z
      .array(
        variantInput.extend({
          optionValues: z
            .record(z.string(), z.string())
            .describe('One value key per option key, e.g. `{ "size": "500g" }`'),
          isActive: z.boolean().default(true).describe('False: a combination not for sale'),
        }),
      )
      .max(MAX_VARIANTS)
      .optional()
      .describe('With `options`, instead of `variant`: every combination, on sale or not'),
  })
  .strict()
  .superRefine(variantsMatchOptions);

export type CreateProductInput = z.infer<typeof createProductBody>;

export const updateProductBody = z
  .object({
    digitalDelivery: z.enum(DIGITAL_DELIVERIES),
    categoryId: z.uuid().nullable(),
    status: z.enum(EDITABLE_STATUSES),
    name,
    slug: localizedSlug,
    description,
    seo: seoInput,
  })
  .partial()
  .strict();

export type UpdateProductInput = z.infer<typeof updateProductBody>;

export const listProductsQuery = paginationQuery.extend({
  q: z.string().trim().min(1).max(SEARCH_MAX_LENGTH).optional().describe('Name or SKU'),
  status: z.enum(PRODUCT_STATUSES).optional().describe('Without it, archived products are hidden'),
  type: z.enum(PRODUCT_TYPES).optional(),
  categoryId: z.uuid().optional(),
  sort: z.enum(ADMIN_PRODUCT_SORTS).default('updatedAt:desc'),
});

export type ListProductsQuery = z.infer<typeof listProductsQuery>;

export const productIdParams = idParams;

// ── Responses ───────────────────────────────────────────────────────────────────────────────────

const nullableLocalized = z.object({ id: z.string().nullable(), en: z.string().nullable() });

export const adminVariantResponse = registry.register(
  'AdminVariant',
  z.object({
    id: z.uuid(),
    sku: z.string(),
    optionValues: z.record(z.string(), z.string()).describe('Option key → value key'),
    price: z.number().int(),
    compareAtPrice: z.number().int().nullable(),
    stock: z.number().int().describe("Its stock pool's"),
    stockPoolId: z.uuid().describe('Variants with the same pool share one stock'),
    weightG: z.number().int().nullable(),
    lengthCm: z.number().int().nullable(),
    widthCm: z.number().int().nullable(),
    heightCm: z.number().int().nullable(),
    isActive: z.boolean(),
    sort: z.number().int(),
  }),
);

export const imageOptionResponse = z
  .object({ key: z.string(), value: z.string() })
  .nullable()
  .describe('The option value the gallery shows this image for, e.g. roast `dark`');

export const adminProductImageResponse = registry.register(
  'AdminProductImage',
  z.object({
    id: z.uuid(),
    url: z.url().describe('Base URL (API contract)'),
    alt: localizedResponse,
    option: imageOptionResponse,
    sort: z.number().int(),
  }),
);

export const adminDigitalFileResponse = registry.register(
  'AdminDigitalFile',
  z.object({
    id: z.uuid(),
    filename: z.string().describe('What buyers download it as'),
    sizeBytes: z.number().int(),
    createdAt: z.iso.datetime(),
  }),
);

export const licenseKeyPoolResponse = registry.register(
  'LicenseKeyPool',
  z.object({
    available: z.number().int().describe('Unused keys; one is taken for each unit sold'),
    low: z.boolean().describe('Fewer than 10 left: time to import more'),
  }),
);

export const productOptionResponse = registry.register(
  'ProductOption',
  z
    .object({
      key: z.string(),
      name: localizedResponse,
      values: z.array(z.object({ key: z.string(), label: localizedResponse })),
      splitsStock: z.boolean().describe('False: the values share one stock'),
    })
    .describe('An option such as size; each variant has one value key per option key'),
);

export const adminProductResponse = registry.register(
  'AdminProduct',
  z.object({
    id: z.uuid(),
    type: z.enum(PRODUCT_TYPES),
    status: z.enum(PRODUCT_STATUSES),
    digitalDelivery: z.enum(DIGITAL_DELIVERIES).nullable(),
    categoryId: z.uuid().nullable(),
    name: localizedResponse,
    slug: localizedResponse,
    description: localizedResponse,
    seo: z.object({ title: nullableLocalized, description: nullableLocalized }),
    images: z.array(adminProductImageResponse).describe('In order; the first is the main image'),
    options: z.array(productOptionResponse),
    variants: z.array(adminVariantResponse),
    digitalFiles: z.array(adminDigitalFileResponse).describe('Products delivered as a file'),
    licenseKeys: licenseKeyPoolResponse.nullable().describe('License-key products; null otherwise'),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  }),
);

export type AdminProductResponse = z.infer<typeof adminProductResponse>;
export type AdminVariantResponse = z.infer<typeof adminVariantResponse>;
export type AdminProductImageResponse = z.infer<typeof adminProductImageResponse>;
export type AdminDigitalFileResponse = z.infer<typeof adminDigitalFileResponse>;
export type LicenseKeyPoolResponse = z.infer<typeof licenseKeyPoolResponse>;

export const adminProductListItem = registry.register(
  'AdminProductListItem',
  z.object({
    id: z.uuid(),
    type: z.enum(PRODUCT_TYPES),
    status: z.enum(PRODUCT_STATUSES),
    categoryId: z.uuid().nullable(),
    name: localizedResponse,
    imageUrl: z.url().nullable().describe('First image, base URL (API contract)'),
    priceMin: z.number().int(),
    priceMax: z.number().int(),
    totalStock: z.number().int().describe('Sum over active variants'),
    variantCount: z.number().int(),
    updatedAt: z.iso.datetime(),
  }),
);

export type AdminProductListItem = z.infer<typeof adminProductListItem>;

// ── Paths ───────────────────────────────────────────────────────────────────────────────────────

const security = [{ [bearerAuth.name]: [] }];
const tags = ['Admin'];
const path = '/api/v1/admin/products';
const json = <T extends z.ZodType>(schema: T) => ({
  body: { content: { 'application/json': { schema } } },
});

registry.registerPath({
  method: 'get',
  path,
  tags,
  summary: 'List products',
  security,
  request: { query: listProductsQuery },
  responses: {
    200: pageResponse('A page of products', adminProductListItem),
    ...errorResponses(400, 401, 403),
  },
});

registry.registerPath({
  method: 'post',
  path,
  tags,
  summary: 'Create a product',
  description:
    'Created with one variant. Slugs (`SLUG_TAKEN`) and the SKU (`SKU_TAKEN`) must be unused.',
  security,
  request: json(createProductBody),
  responses: {
    201: dataResponse('The new product', adminProductResponse),
    ...errorResponses(400, 401, 403, 409),
  },
});

registry.registerPath({
  method: 'get',
  path: `${path}/{id}`,
  tags,
  summary: 'Get a product with its variants',
  security,
  request: { params: productIdParams },
  responses: {
    200: dataResponse('The product', adminProductResponse),
    ...errorResponses(400, 401, 403, 404),
  },
});

registry.registerPath({
  method: 'patch',
  path: `${path}/{id}`,
  tags,
  summary: 'Edit a product',
  description: 'The type is fixed once created.',
  security,
  request: { params: productIdParams, ...json(updateProductBody) },
  responses: {
    200: dataResponse('The product', adminProductResponse),
    ...errorResponses(400, 401, 403, 404, 409),
  },
});

import { z } from 'zod';

import { idParams } from '@/lib/id-params';
import { localeQuery, localizedResponse, localizedText } from '@/lib/localized';
import { localizedSlug } from '@/lib/slug';
import { bearerAuth, dataResponse, errorResponses, registry } from '@/openapi/registry';

import { CATEGORY_NAME_MAX_LENGTH } from './categories.constants';

export const adminCategoryResponse = registry.register(
  'AdminCategory',
  z.object({
    id: z.uuid(),
    parentId: z.uuid().nullable().describe('Set for a subcategory (one level deep)'),
    name: localizedResponse,
    slug: localizedResponse,
    sort: z.number().int().describe('Position among categories with the same parent'),
    productCount: z.number().int(),
    childCount: z.number().int(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  }),
);

export type AdminCategoryResponse = z.infer<typeof adminCategoryResponse>;

export const publicCategoryResponse = registry.register(
  'Category',
  z.object({
    id: z.uuid(),
    parentId: z.uuid().nullable(),
    name: z.string(),
    slug: z.string().describe('URL segment in the requested language'),
    sort: z.number().int(),
  }),
);

export type PublicCategoryResponse = z.infer<typeof publicCategoryResponse>;

export const publicCategoriesQuery = localeQuery;

const name = localizedText(CATEGORY_NAME_MAX_LENGTH);

export const createCategoryBody = z
  .object({
    name,
    slug: localizedSlug,
    parentId: z.uuid().nullable().default(null),
  })
  .strict();

export type CreateCategoryInput = z.infer<typeof createCategoryBody>;

export const updateCategoryBody = z
  .object({ name, slug: localizedSlug, parentId: z.uuid().nullable() })
  .partial()
  .strict();

export type UpdateCategoryInput = z.infer<typeof updateCategoryBody>;

export const reorderCategoriesBody = z
  .object({
    parentId: z.uuid().nullable().describe('Whose subcategories to reorder; null for top level'),
    ids: z.array(z.uuid()).min(1).describe('Every category with that parent, in the new order'),
  })
  .strict();

export type ReorderCategoriesInput = z.infer<typeof reorderCategoriesBody>;

export const categoryIdParams = idParams;

const security = [{ [bearerAuth.name]: [] }];
const tags = ['Admin'];
const path = '/api/v1/admin/categories';
const idPath = `${path}/{id}`;
const json = <T extends z.ZodType>(schema: T) => ({
  body: { content: { 'application/json': { schema } } },
});

registry.registerPath({
  method: 'get',
  path,
  tags,
  summary: 'List all categories',
  description: 'Every category, ordered by position, with product and subcategory counts.',
  security,
  responses: {
    200: dataResponse('The categories', z.array(adminCategoryResponse)),
    ...errorResponses(401, 403),
  },
});

registry.registerPath({
  method: 'post',
  path,
  tags,
  summary: 'Create a category',
  description: 'Added at the end of its parent. Slugs must be unused (`SLUG_TAKEN`).',
  security,
  request: json(createCategoryBody),
  responses: {
    201: dataResponse('The new category', adminCategoryResponse),
    ...errorResponses(400, 401, 403, 409),
  },
});

registry.registerPath({
  method: 'put',
  path: `${path}/order`,
  tags,
  summary: 'Reorder categories',
  description: 'Sets the order of all categories with one parent. Returns every category.',
  security,
  request: json(reorderCategoriesBody),
  responses: {
    200: dataResponse('The categories', z.array(adminCategoryResponse)),
    ...errorResponses(400, 401, 403),
  },
});

registry.registerPath({
  method: 'get',
  path: idPath,
  tags,
  summary: 'Get a category',
  security,
  request: { params: categoryIdParams },
  responses: {
    200: dataResponse('The category', adminCategoryResponse),
    ...errorResponses(400, 401, 403, 404),
  },
});

registry.registerPath({
  method: 'patch',
  path: idPath,
  tags,
  summary: 'Edit a category',
  description: 'Moving it to another parent puts it at the end there.',
  security,
  request: { params: categoryIdParams, ...json(updateCategoryBody) },
  responses: {
    200: dataResponse('The category', adminCategoryResponse),
    ...errorResponses(400, 401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'delete',
  path: idPath,
  tags,
  summary: 'Delete a category',
  description:
    'Only empty categories: one with products or subcategories is refused (`CATEGORY_IN_USE`).',
  security,
  request: { params: categoryIdParams },
  responses: {
    204: { description: 'Deleted' },
    ...errorResponses(400, 401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/categories',
  tags: ['Catalog'],
  summary: 'List categories for the store',
  description:
    'Every category in one language, ordered by position; subcategories have a `parentId`.',
  request: { query: publicCategoriesQuery },
  responses: {
    200: dataResponse('The categories', z.array(publicCategoryResponse)),
    ...errorResponses(400),
  },
});

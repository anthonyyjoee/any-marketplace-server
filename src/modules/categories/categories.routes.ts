import { Router } from 'express';

import { requireAdmin } from '@/lib/auth/middleware';
import { validate } from '@/lib/validate';

import { create, get, list, listPublic, remove, reorder, update } from './categories.controller';
import {
  categoryIdParams,
  createCategoryBody,
  publicCategoriesQuery,
  reorderCategoriesBody,
  updateCategoryBody,
} from './categories.schemas';

/** `/api/v1/admin/categories`: category management (ADM-3). */
export const adminCategoriesRouter = Router();

adminCategoriesRouter.use(requireAdmin);
adminCategoriesRouter.get('/', list);
adminCategoriesRouter.post('/', validate({ body: createCategoryBody }), create);
// Before `/:id`, so "order" isn't read as an id.
adminCategoriesRouter.put('/order', validate({ body: reorderCategoriesBody }), reorder);
adminCategoriesRouter.get('/:id', validate({ params: categoryIdParams }), get);
adminCategoriesRouter.patch(
  '/:id',
  validate({ params: categoryIdParams, body: updateCategoryBody }),
  update,
);
adminCategoriesRouter.delete('/:id', validate({ params: categoryIdParams }), remove);

/** `/api/v1/categories`: the storefront's category list. */
export const categoriesRouter = Router();

categoriesRouter.get('/', validate({ query: publicCategoriesQuery }), listPublic);

import { Router } from 'express';

import { requireAdmin } from '@/lib/auth/middleware';
import { validate } from '@/lib/validate';

import { create, get, list, update } from './products.controller';
import {
  createProductBody,
  listProductsQuery,
  productIdParams,
  updateProductBody,
} from './products.schemas';

/** `/api/v1/admin/products`: product management (ADM-2). */
export const adminProductsRouter = Router();

adminProductsRouter.use(requireAdmin);
adminProductsRouter.get('/', validate({ query: listProductsQuery }), list);
adminProductsRouter.post('/', validate({ body: createProductBody }), create);
adminProductsRouter.get('/:id', validate({ params: productIdParams }), get);
adminProductsRouter.patch(
  '/:id',
  validate({ params: productIdParams, body: updateProductBody }),
  update,
);

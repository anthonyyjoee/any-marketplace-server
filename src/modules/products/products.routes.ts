import { Router } from 'express';

import { requireAdmin } from '@/lib/auth/middleware';
import { validate } from '@/lib/validate';

import {
  addImage,
  create,
  get,
  list,
  patchVariant,
  putOptions,
  removeImage,
  reorderImages,
  update,
  updateImage,
} from './products.controller';
import {
  addImageBody,
  imageParams,
  reorderImagesBody,
  updateImageBody,
} from './products.images.schemas';
import {
  createProductBody,
  listProductsQuery,
  productIdParams,
  updateProductBody,
} from './products.schemas';
import { setOptionsBody, updateVariantBody, variantParams } from './products.variants.schemas';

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
adminProductsRouter.put(
  '/:id/options',
  validate({ params: productIdParams, body: setOptionsBody }),
  putOptions,
);
adminProductsRouter.patch(
  '/:id/variants/:variantId',
  validate({ params: variantParams, body: updateVariantBody }),
  patchVariant,
);
adminProductsRouter.post(
  '/:id/images',
  validate({ params: productIdParams, body: addImageBody }),
  addImage,
);
adminProductsRouter.put(
  '/:id/images/order',
  validate({ params: productIdParams, body: reorderImagesBody }),
  reorderImages,
);
adminProductsRouter.patch(
  '/:id/images/:imageId',
  validate({ params: imageParams, body: updateImageBody }),
  updateImage,
);
adminProductsRouter.delete('/:id/images/:imageId', validate({ params: imageParams }), removeImage);

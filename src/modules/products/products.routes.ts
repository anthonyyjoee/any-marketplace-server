import { Router } from 'express';

import { requireAdmin } from '@/lib/auth/middleware';
import { validate } from '@/lib/validate';

import { saveVariantsBody } from './products.bulk.schemas';
import {
  addFile,
  addImage,
  archive,
  archiveMany,
  create,
  duplicate,
  get,
  getStore,
  importKeys,
  list,
  listStore,
  patchVariant,
  putOptions,
  putPrice,
  putStock,
  putVariants,
  removeFile,
  removeImage,
  reorderImages,
  update,
  updateImage,
} from './products.controller';
import { addFileBody, fileParams, importKeysBody } from './products.digital.schemas';
import {
  addImageBody,
  imageParams,
  reorderImagesBody,
  updateImageBody,
} from './products.images.schemas';
import { setPriceBody, setStockBody } from './products.inventory.schemas';
import { archiveProductsBody } from './products.lifecycle.schemas';
import {
  publicProductParams,
  publicProductQuery,
  publicProductsQuery,
} from './products.public.schemas';
import {
  createProductBody,
  listProductsQuery,
  productIdParams,
  updateProductBody,
} from './products.schemas';
import { setOptionsBody, updateVariantBody, variantParams } from './products.variants.schemas';

/** `/api/v1/products`: the store's catalog (CAT-1, CAT-2). */
export const productsRouter = Router();

productsRouter.get('/', validate({ query: publicProductsQuery }), listStore);
productsRouter.get(
  '/:slug',
  validate({ params: publicProductParams, query: publicProductQuery }),
  getStore,
);

/** `/api/v1/admin/products`: product management (ADM-2). */
export const adminProductsRouter = Router();

adminProductsRouter.use(requireAdmin);
adminProductsRouter.get('/', validate({ query: listProductsQuery }), list);
adminProductsRouter.post('/', validate({ body: createProductBody }), create);
adminProductsRouter.post('/archive', validate({ body: archiveProductsBody }), archiveMany);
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
adminProductsRouter.put(
  '/:id/variants',
  validate({ params: productIdParams, body: saveVariantsBody }),
  putVariants,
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
adminProductsRouter.put(
  '/:id/variants/:variantId/price',
  validate({ params: variantParams, body: setPriceBody }),
  putPrice,
);
adminProductsRouter.put(
  '/:id/variants/:variantId/stock',
  validate({ params: variantParams, body: setStockBody }),
  putStock,
  putVariants,
);
adminProductsRouter.post(
  '/:id/files',
  validate({ params: productIdParams, body: addFileBody }),
  addFile,
);
adminProductsRouter.delete('/:id/files/:fileId', validate({ params: fileParams }), removeFile);
adminProductsRouter.post(
  '/:id/license-keys',
  validate({ params: productIdParams, body: importKeysBody }),
  importKeys,
);
adminProductsRouter.post('/:id/archive', validate({ params: productIdParams }), archive);
adminProductsRouter.post('/:id/duplicate', validate({ params: productIdParams }), duplicate);

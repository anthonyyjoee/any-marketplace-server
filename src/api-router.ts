import { Router } from 'express';

import { adminCategoriesRouter, categoriesRouter } from '@/modules/categories/categories.routes';
import { adminContentRouter, contentRouter } from '@/modules/content/content.routes';
import { adminProductsRouter, productsRouter } from '@/modules/products/products.routes';
import { meRouter } from '@/modules/profiles/profiles.routes';
import { adminUploadsRouter } from '@/modules/uploads/uploads.routes';

/** Every versioned endpoint, mounted at `/api/v1` by createApp. */
export const apiRouter = Router();

apiRouter.use('/me', meRouter);
apiRouter.use('/categories', categoriesRouter);
apiRouter.use('/products', productsRouter);
apiRouter.use('/content', contentRouter);
apiRouter.use('/admin/uploads', adminUploadsRouter);
apiRouter.use('/admin/categories', adminCategoriesRouter);
apiRouter.use('/admin/products', adminProductsRouter);
apiRouter.use('/admin/content', adminContentRouter);

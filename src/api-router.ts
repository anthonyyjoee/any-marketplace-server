import { Router } from 'express';

import { myAddressesRouter } from '@/modules/addresses/addresses.routes';
import { adminAuditLogsRouter } from '@/modules/audit/audit.routes';
import { cartRouter } from '@/modules/cart/cart.routes';
import { adminCategoriesRouter, categoriesRouter } from '@/modules/categories/categories.routes';
import { checkoutRouter } from '@/modules/checkout/checkout.routes';
import { adminContentRouter, contentRouter } from '@/modules/content/content.routes';
import { adminCustomersRouter } from '@/modules/customers/customers.routes';
import { downloadsRouter, myLibraryRouter } from '@/modules/downloads/downloads.routes';
import { myInvoicesRouter } from '@/modules/invoices/invoices.routes';
import { adminOrdersRouter } from '@/modules/orders/orders.admin.routes';
import { myOrdersRouter, ordersRouter } from '@/modules/orders/orders.routes';
import { adminProductsRouter, productsRouter } from '@/modules/products/products.routes';
import { meRouter } from '@/modules/profiles/profiles.routes';
import { adminSettingsRouter, storeRouter } from '@/modules/settings/settings.routes';
import { shippingRouter } from '@/modules/shipping/shipping.routes';
import { adminStatsRouter } from '@/modules/stats/stats.routes';
import { adminUploadsRouter } from '@/modules/uploads/uploads.routes';
import { webhooksRouter } from '@/modules/webhooks/webhooks.routes';

/** Every versioned endpoint, mounted at `/api/v1` by createApp. */
export const apiRouter = Router();

apiRouter.use('/me/orders', myOrdersRouter, myInvoicesRouter);
apiRouter.use('/me/addresses', myAddressesRouter);
apiRouter.use('/me/library', myLibraryRouter);
apiRouter.use('/me', meRouter);
apiRouter.use('/categories', categoriesRouter);
apiRouter.use('/products', productsRouter);
apiRouter.use('/content', contentRouter);
apiRouter.use('/store', storeRouter);
apiRouter.use('/cart', cartRouter);
apiRouter.use('/shipping', shippingRouter);
apiRouter.use('/checkout', checkoutRouter);
apiRouter.use('/orders', ordersRouter);
apiRouter.use('/downloads', downloadsRouter);
apiRouter.use('/webhooks', webhooksRouter);
apiRouter.use('/admin/uploads', adminUploadsRouter);
apiRouter.use('/admin/categories', adminCategoriesRouter);
apiRouter.use('/admin/products', adminProductsRouter);
apiRouter.use('/admin/content', adminContentRouter);
apiRouter.use('/admin/settings', adminSettingsRouter);
apiRouter.use('/admin/orders', adminOrdersRouter);
apiRouter.use('/admin/stats', adminStatsRouter);
apiRouter.use('/admin/customers', adminCustomersRouter);
apiRouter.use('/admin/audit-logs', adminAuditLogsRouter);

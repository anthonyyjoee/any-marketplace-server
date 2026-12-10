import { Router } from 'express';

import { requireAdmin } from '@/lib/auth/middleware';
import { validate } from '@/lib/validate';

import {
  changeOrdersStatusBody,
  changeOrderStatusBody,
  orderItemParams,
  orderNotesBody,
  shipOrderBody,
} from './orders.admin.actions.schemas';
import {
  cancel,
  changeManyStatuses,
  changeStatus,
  get,
  list,
  packingSlip,
  refund,
  resetDownloads,
  saveNotes,
  ship,
} from './orders.admin.controller';
import { listAdminOrdersQuery, orderNumberParams } from './orders.admin.schemas';
import { refundOrderBody } from './orders.refunds.schemas';

/** `/api/v1/admin/orders`: every order, for the admin (ADM-4). */
export const adminOrdersRouter = Router();

const params = orderNumberParams;

adminOrdersRouter.use(requireAdmin);
adminOrdersRouter.get('/', validate({ query: listAdminOrdersQuery }), list);
adminOrdersRouter.post('/status', validate({ body: changeOrdersStatusBody }), changeManyStatuses);
adminOrdersRouter.get('/:number', validate({ params }), get);
adminOrdersRouter.get('/:number/packing-slip', validate({ params }), packingSlip);
adminOrdersRouter.patch(
  '/:number/status',
  validate({ params, body: changeOrderStatusBody }),
  changeStatus,
);
adminOrdersRouter.post('/:number/ship', validate({ params, body: shipOrderBody }), ship);
adminOrdersRouter.post('/:number/cancel', validate({ params }), cancel);
adminOrdersRouter.put('/:number/notes', validate({ params, body: orderNotesBody }), saveNotes);
adminOrdersRouter.post('/:number/refunds', validate({ params, body: refundOrderBody }), refund);
adminOrdersRouter.post(
  '/:number/items/:itemId/downloads/reset',
  validate({ params: orderItemParams }),
  resetDownloads,
);

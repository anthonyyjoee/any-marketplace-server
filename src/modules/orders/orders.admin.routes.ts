import { Router } from 'express';

import { requireAdmin } from '@/lib/auth/middleware';
import { validate } from '@/lib/validate';

import { changeStatus, get, list, ship } from './orders.admin.controller';
import {
  changeOrderStatusBody,
  listAdminOrdersQuery,
  orderNumberParams,
  shipOrderBody,
} from './orders.admin.schemas';

/** `/api/v1/admin/orders`: every order, for the admin (ADM-4). */
export const adminOrdersRouter = Router();

adminOrdersRouter.use(requireAdmin);
adminOrdersRouter.get('/', validate({ query: listAdminOrdersQuery }), list);
adminOrdersRouter.get('/:number', validate({ params: orderNumberParams }), get);
adminOrdersRouter.patch(
  '/:number/status',
  validate({ params: orderNumberParams, body: changeOrderStatusBody }),
  changeStatus,
);
adminOrdersRouter.post(
  '/:number/ship',
  validate({ params: orderNumberParams, body: shipOrderBody }),
  ship,
);

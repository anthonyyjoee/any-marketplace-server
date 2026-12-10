import { Router } from 'express';

import { requireAuth } from '@/lib/auth/middleware';
import { rateLimit } from '@/lib/rate-limit';
import { validate } from '@/lib/validate';

import { getMine, listMine, lookup, status } from './orders.customer.controller';
import {
  LOOKUP_LIMIT,
  myOrderQuery,
  myOrdersQuery,
  orderLookupBody,
  orderLookupQuery,
  orderNumberParams,
  orderStatusParams,
} from './orders.customer.schemas';

/** `/api/v1/me/orders`: the signed-in customer's orders (ACC-2). */
export const myOrdersRouter = Router();

myOrdersRouter.use(requireAuth);
myOrdersRouter.get('/', validate({ query: myOrdersQuery }), listMine);
myOrdersRouter.get(
  '/:number',
  validate({ params: orderNumberParams, query: myOrderQuery }),
  getMine,
);

/** `/api/v1/orders`: orders for guests, who have no account to find them in. */
export const ordersRouter = Router();

ordersRouter.post(
  '/lookup',
  rateLimit(LOOKUP_LIMIT),
  validate({ query: orderLookupQuery, body: orderLookupBody }),
  lookup,
);
ordersRouter.get('/status/:token', validate({ params: orderStatusParams }), status);

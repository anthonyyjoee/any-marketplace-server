import { Router } from 'express';

import { requireAuth } from '@/lib/auth/middleware';
import { validate } from '@/lib/validate';

import { getMine, listMine } from './orders.customer.controller';
import { myOrderQuery, myOrdersQuery, orderNumberParams } from './orders.customer.schemas';

/** `/api/v1/me/orders`: the signed-in customer's orders (ACC-2). */
export const myOrdersRouter = Router();

myOrdersRouter.use(requireAuth);
myOrdersRouter.get('/', validate({ query: myOrdersQuery }), listMine);
myOrdersRouter.get(
  '/:number',
  validate({ params: orderNumberParams, query: myOrderQuery }),
  getMine,
);

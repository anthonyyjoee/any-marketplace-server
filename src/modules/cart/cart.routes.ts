import { Router } from 'express';

import { optionalAuth, requireAuth } from '@/lib/auth/middleware';
import { validate } from '@/lib/validate';

import { add, get, merge, remove, update } from './cart.controller';
import { requireStoreOrigin } from './cart.origin';
import { addItemBody, cartLineParams, cartQuery, updateItemBody } from './cart.schemas';

/** `/api/v1/cart`: the signed-in customer's cart, or a guest's by cookie (CART-1, CART-2). */
export const cartRouter = Router();

cartRouter.use(requireStoreOrigin, optionalAuth);
cartRouter.get('/', validate({ query: cartQuery }), get);
cartRouter.post('/items', validate({ query: cartQuery, body: addItemBody }), add);
cartRouter.patch(
  '/items/:id',
  validate({ params: cartLineParams, query: cartQuery, body: updateItemBody }),
  update,
);
cartRouter.delete('/items/:id', validate({ params: cartLineParams, query: cartQuery }), remove);
cartRouter.post('/merge', requireAuth, validate({ query: cartQuery }), merge);

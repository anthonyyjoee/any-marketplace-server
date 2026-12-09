import { Router } from 'express';

import { optionalAuth } from '@/lib/auth/middleware';
import { validate } from '@/lib/validate';

import { get } from './cart.controller';
import { cartQuery } from './cart.schemas';

/** `/api/v1/cart`: the signed-in customer's cart, or a guest's by cookie (CART-1). */
export const cartRouter = Router();

cartRouter.use(optionalAuth);
cartRouter.get('/', validate({ query: cartQuery }), get);

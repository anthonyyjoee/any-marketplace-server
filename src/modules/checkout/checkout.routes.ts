import { Router } from 'express';

import { optionalAuth } from '@/lib/auth/middleware';
import { rateLimit } from '@/lib/rate-limit';
import { validate } from '@/lib/validate';
import { requireStoreOrigin } from '@/modules/cart/cart.origin';

import { submit } from './checkout.controller';
import { CHECKOUT_LIMIT, checkoutBody, checkoutQuery } from './checkout.schemas';

/** `/api/v1/checkout`: turns the cart into an order and starts its payment (CHK-1–3). */
export const checkoutRouter = Router();

// The guest cart comes from its cookie, so the request must come from the store (as for the cart).
checkoutRouter.use(rateLimit(CHECKOUT_LIMIT), requireStoreOrigin, optionalAuth);
checkoutRouter.post('/', validate({ query: checkoutQuery, body: checkoutBody }), submit);

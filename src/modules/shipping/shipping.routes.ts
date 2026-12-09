import { Router } from 'express';

import { validate } from '@/lib/validate';

import { destinations, rates } from './shipping.controller';
import { destinationsQuery, ratesBody } from './shipping.schemas';

/** `/api/v1/shipping`: destination search and rates for the checkout's address step (SHP-1). */
export const shippingRouter = Router();

shippingRouter.get('/destinations', validate({ query: destinationsQuery }), destinations);
shippingRouter.post('/rates', validate({ body: ratesBody }), rates);

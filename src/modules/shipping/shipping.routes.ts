import { Router } from 'express';

import { rateLimit } from '@/lib/rate-limit';
import { validate } from '@/lib/validate';

import { destinations, rates } from './shipping.controller';
import { DESTINATIONS_LIMIT, destinationsQuery, RATES_LIMIT, ratesBody } from './shipping.schemas';

/** `/api/v1/shipping`: destination search and rates for the checkout's address step (SHP-1). */
export const shippingRouter = Router();

shippingRouter.get(
  '/destinations',
  rateLimit(DESTINATIONS_LIMIT),
  validate({ query: destinationsQuery }),
  destinations,
);
shippingRouter.post('/rates', rateLimit(RATES_LIMIT), validate({ body: ratesBody }), rates);

import { Router } from 'express';

import { requireAuth } from '@/lib/auth/middleware';
import { validate } from '@/lib/validate';

import { create, list, remove, update } from './addresses.controller';
import { addressParams, createAddressBody, updateAddressBody } from './addresses.schemas';

/** `/api/v1/me/addresses`: the signed-in customer's saved addresses. */
export const myAddressesRouter = Router();

myAddressesRouter.use(requireAuth);
myAddressesRouter.get('/', list);
myAddressesRouter.post('/', validate({ body: createAddressBody }), create);
myAddressesRouter.patch(
  '/:id',
  validate({ params: addressParams, body: updateAddressBody }),
  update,
);
myAddressesRouter.delete('/:id', validate({ params: addressParams }), remove);

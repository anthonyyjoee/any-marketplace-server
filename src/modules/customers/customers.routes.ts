import { Router } from 'express';

import { requireAdmin } from '@/lib/auth/middleware';
import { validate } from '@/lib/validate';

import { get, list } from './customers.controller';
import { customerParams, listCustomersQuery } from './customers.schemas';

/** `/api/v1/admin/customers`: customer accounts, read-only (ADM-5). */
export const adminCustomersRouter = Router();

adminCustomersRouter.use(requireAdmin);
adminCustomersRouter.get('/', validate({ query: listCustomersQuery }), list);
adminCustomersRouter.get('/:id', validate({ params: customerParams }), get);

import { Router } from 'express';

import { requireAuth } from '@/lib/auth/middleware';
import { validate } from '@/lib/validate';

import { downloadInvoice } from './invoices.controller';
import { invoiceParams } from './invoices.schemas';

/** `/api/v1/me/orders`: invoices of the signed-in customer's orders. */
export const myInvoicesRouter = Router();

myInvoicesRouter.get(
  '/:number/invoice',
  requireAuth,
  validate({ params: invoiceParams }),
  downloadInvoice,
);

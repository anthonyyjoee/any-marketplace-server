import express, { Router } from 'express';
import { z } from 'zod';

import { validate } from '@/lib/validate';

import { settleFromPage, showFakePayment } from './fake-payments.controller';
import { FAKE_PAYMENT_OUTCOMES, fakePaymentParams } from './fake-payments.schemas';

/**
 * The fake provider's payment page, mounted at `/dev/fake-payments` only on local runs with
 * `PAYMENT_PROVIDER=fake` (see hasFakePaymentPage). Not part of the API.
 */
export const fakePaymentsRouter = Router();

fakePaymentsRouter.get('/:ref', validate({ params: fakePaymentParams }), showFakePayment);
fakePaymentsRouter.post(
  '/:ref/settle',
  express.urlencoded({ extended: false, limit: '1kb' }),
  validate({
    params: fakePaymentParams,
    body: z.object({ outcome: z.enum(FAKE_PAYMENT_OUTCOMES) }),
  }),
  settleFromPage,
);

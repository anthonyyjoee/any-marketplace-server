import type { Request, Response } from 'express';

import type { ValidatedRequest } from '@/lib/validate';

import { fakePagePolicy, renderFakePaymentPage } from './fake-payments.page';
import type { fakePaymentParams, FakePaymentOutcome } from './fake-payments.schemas';
import { findFakePayment, settleFakePayment } from './fake-payments.service';

type PaymentRequest = ValidatedRequest<{ params: typeof fakePaymentParams }>;

export function showFakePayment(req: Request, res: Response): void {
  const { ref } = (req as PaymentRequest).params;
  const payment = findFakePayment(ref);
  res
    .status(200)
    .set('Content-Security-Policy', fakePagePolicy(payment.returnUrl))
    .set('Cache-Control', 'no-store')
    .type('html')
    .send(renderFakePaymentPage(payment));
}

export async function settleFromPage(req: Request, res: Response): Promise<void> {
  const { ref } = (req as PaymentRequest).params;
  const { outcome } = req.body as { outcome: FakePaymentOutcome };
  res.redirect(303, await settleFakePayment(ref, outcome));
}

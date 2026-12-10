import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors/app-error';
import { logger } from '@/lib/logger';
import { applyPaymentUpdate } from '@/modules/orders/orders.payment.service';
import { isFakePayment } from '@/providers/payment/fake/fake.payment';
import { getPayments } from '@/providers/payment/payment';

import type { FakePaymentOutcome } from './fake-payments.schemas';

export type FakePaymentView = {
  providerRef: string;
  orderNumber: string;
  amount: bigint;
  status: 'pending' | 'paid' | 'expired' | 'failed';
  /** The store page the customer goes back to. */
  returnUrl: string;
};

function fakePayments() {
  const payments = getPayments();
  if (!isFakePayment(payments)) throw new AppError('NOT_FOUND', 404, 'Not found');
  return payments;
}

/** A payment the fake provider made, for its page. Payments live in memory: a restart drops them. */
export function findFakePayment(providerRef: string): FakePaymentView {
  const payment = fakePayments().payments.get(providerRef);
  if (!payment) throw new AppError('NOT_FOUND', 404, 'No such payment; the API may have restarted');
  return {
    providerRef,
    orderNumber: payment.orderNumber,
    amount: payment.amount,
    status: payment.status,
    returnUrl: payment.request.returnUrl,
  };
}

/**
 * Pays or expires a pending fake payment and applies it to its order the way Xendit's callback
 * would (CHK-4, CHK-5). A payment already settled is left as it is. Returns where the customer
 * goes next.
 */
export async function settleFakePayment(
  providerRef: string,
  outcome: FakePaymentOutcome,
  now = new Date(),
): Promise<string> {
  const payments = fakePayments();
  const payment = findFakePayment(providerRef);
  if (payment.status === 'pending') {
    if (outcome === 'paid') payments.pay(providerRef);
    else payments.expire(providerRef);
    const state = await payments.getPayment(providerRef);
    const result = await prisma.$transaction((tx) =>
      applyPaymentUpdate(tx, { provider: 'fake', state }, now),
    );
    logger.info({ order: payment.orderNumber, outcome: result }, 'fake payment settled');
  }
  return payment.returnUrl;
}

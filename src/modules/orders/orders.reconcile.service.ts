import { prisma } from '@/lib/db';
import { logger } from '@/lib/logger';
import { getPayments } from '@/providers/payment/payment';
import type { PaymentProvider, PaymentState } from '@/providers/payment/payment.provider';

import { RECONCILE_AFTER_MINUTES, RECONCILE_BATCH_SIZE } from './orders.constants';
import { applyPaymentUpdate } from './orders.payment.service';
import { findPendingPaymentsBefore, touchPayment } from './orders.repository';

/** What the provider says about the payment now; null when it can't say, to ask again next run. */
async function askProvider(
  payments: PaymentProvider,
  providerRef: string,
): Promise<PaymentState | null> {
  try {
    return await payments.getPayment(providerRef);
  } catch (error) {
    logger.warn({ err: error, ref: providerRef }, 'payment status unavailable');
    return null;
  }
}

/**
 * Asks the payment provider about payments still pending a few minutes after they started, and
 * applies what it says as a callback would (CHK-4): a callback lost or refused on its way here
 * doesn't leave a paid order waiting. Returns how many payments it applied.
 */
export async function reconcilePendingPayments(now = new Date()): Promise<number> {
  const payments = getPayments();
  const startedBefore = new Date(now.getTime() - RECONCILE_AFTER_MINUTES * 60_000);
  let changed = 0;
  for (const { providerRef } of await findPendingPaymentsBefore(
    payments.name,
    startedBefore,
    RECONCILE_BATCH_SIZE,
  )) {
    const state = await askProvider(payments, providerRef);
    const outcome =
      state && state.status !== 'pending'
        ? await prisma.$transaction((tx) =>
            applyPaymentUpdate(tx, { provider: payments.name, state }, now),
          )
        : null;
    if (outcome && outcome !== 'ignored') {
      logger.info({ order: state?.orderNumber, outcome }, 'payment reconciled');
      changed += 1;
    } else {
      // Still pending, or not ours to apply: look at the others first next time.
      await touchPayment(payments.name, providerRef);
    }
  }
  return changed;
}

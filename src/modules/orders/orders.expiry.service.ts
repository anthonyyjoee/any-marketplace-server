import { logger } from '@/lib/logger';
import { getPayments } from '@/providers/payment/payment';
import type { PaymentStatus } from '@/providers/payment/payment.provider';

import { cancelUnpaidOrder } from './orders.cancel.service';
import { EXPIRY_BATCH_SIZE, RESERVATION_MINUTES } from './orders.constants';
import { findUnpaidOrdersBefore, updatePaymentStatus } from './orders.repository';
import type { OrderWithLatestPayment } from './orders.repository';

type Payment = OrderWithLatestPayment['payments'][number];

/**
 * What the provider says about the payment now; null when it can't be asked (it failed, or the
 * payment was taken by a provider no longer configured), so its own expiry decides.
 */
async function currentStatus(payment: Payment): Promise<PaymentStatus | null> {
  const payments = getPayments();
  if (payment.provider !== payments.name) return null;
  try {
    return (await payments.getPayment(payment.providerRef)).status;
  } catch (error) {
    logger.warn({ err: error, payment: payment.id }, 'payment status unavailable');
    return null;
  }
}

/** Whether an unpaid order's time is up: its payment expired or failed, or never started. */
async function hasExpired(order: OrderWithLatestPayment, now: Date): Promise<boolean> {
  const [payment] = order.payments;
  if (!payment) return true;
  const status = await currentStatus(payment);
  // Paid, and the callback is late: the payment callback or reconciliation marks it paid.
  if (status === 'paid') return false;
  if (status === 'expired' || status === 'failed') {
    await updatePaymentStatus(payment.id, status);
    return true;
  }
  const expiresAt = payment.expiresAt ?? new Date(0);
  if (expiresAt > now) return false;
  await updatePaymentStatus(payment.id, 'expired');
  return true;
}

/**
 * Cancels orders left unpaid past their 30 minutes and gives their stock back (CHK-5); returns
 * how many it cancelled. Each order is checked with the payment provider first, so a payment made
 * at the last moment isn't cancelled. Safe to run twice; a run catches up on everything missed.
 */
export async function releaseExpiredOrders(now = new Date()): Promise<number> {
  const placedBefore = new Date(now.getTime() - RESERVATION_MINUTES * 60_000);
  let cancelled = 0;
  for (const order of await findUnpaidOrdersBefore(placedBefore, EXPIRY_BATCH_SIZE)) {
    if ((await hasExpired(order, now)) && (await cancelUnpaidOrder(order.id, null, now))) {
      cancelled += 1;
    }
  }
  if (cancelled > 0) logger.info({ cancelled }, 'cancelled expired unpaid orders');
  return cancelled;
}

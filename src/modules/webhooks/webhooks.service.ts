import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors/app-error';
import { logger } from '@/lib/logger';
import { applyPaymentUpdate } from '@/modules/orders/orders.payment.service';
import { applyRefundUpdate } from '@/modules/orders/orders.refunds.service';
import { getPayments } from '@/providers/payment/payment';
import type {
  CallbackRequest,
  PaymentCallback,
  RefundCallback,
} from '@/providers/payment/payment.provider';
import { PaymentCallbackError } from '@/providers/payment/payment.provider';

import { claimWebhookEvent, markWebhookEventProcessed } from './webhooks.repository';

export type CallbackProvider = 'xendit';

/** `processed` the first time an event arrives, `duplicate` for every delivery after. */
export type CallbackOutcome = 'processed' | 'duplicate';

/** The callback, checked by the provider it claims to come from (CHK-4). */
function readCallback(
  provider: CallbackProvider,
  request: CallbackRequest,
): PaymentCallback | RefundCallback {
  const payments = getPayments();
  // Callbacks for a provider the API isn't using now are refused like an unknown route.
  if (payments.name !== provider || !payments.parseCallback) {
    throw new AppError('NOT_FOUND', 404, 'Not found');
  }
  try {
    return payments.parseCallback(request);
  } catch (error) {
    if (!(error instanceof PaymentCallbackError)) throw error;
    if (error.reason === 'unauthenticated') {
      throw new AppError('UNAUTHENTICATED', 401, 'Callback not verified');
    }
    throw new AppError('VALIDATION_ERROR', 400, 'Not a callback this provider sends');
  }
}

/**
 * Handles a payment or refund callback once however often it is delivered (CHK-4): it is verified, its
 * event recorded in `webhook_events`, and applied in the same transaction that marks the event
 * processed. If applying fails, nothing is kept and the provider's retry tries again.
 */
export async function receivePaymentCallback(
  provider: CallbackProvider,
  request: CallbackRequest,
  now = new Date(),
): Promise<CallbackOutcome> {
  const callback = readCallback(provider, request);
  return prisma.$transaction(async (tx) => {
    const event = await claimWebhookEvent(tx, {
      provider,
      eventId: callback.eventId,
      type: callback.type,
    });
    if (event.processedAt) return 'duplicate';
    if ('refund' in callback) {
      const outcome = await applyRefundUpdate(tx, provider, callback.refund, now);
      logger.info({ eventId: callback.eventId, outcome }, 'refund callback applied');
    } else {
      const outcome = await applyPaymentUpdate(
        tx,
        { provider, state: callback.payment, raw: callback.raw },
        now,
      );
      logger.info(
        { eventId: callback.eventId, order: callback.payment.orderNumber, outcome },
        'payment callback applied',
      );
    }
    await markWebhookEventProcessed(tx, event.id, now);
    return 'processed';
  });
}

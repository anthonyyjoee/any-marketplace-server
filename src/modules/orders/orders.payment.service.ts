import type { Prisma } from '@/generated/prisma/client';
import type { Transaction } from '@/lib/db';
import { AppError } from '@/lib/errors/app-error';
import { logger } from '@/lib/logger';
import { recordAudit } from '@/modules/audit/audit.service';
import { assignLicenseKeys } from '@/modules/downloads/downloads.keys.service';
import { createDownloads } from '@/modules/downloads/downloads.service';
import { queueOrderEmail } from '@/modules/emails/emails.service';
import { takeStock } from '@/modules/products/products.stock.service';
import type { PaymentState } from '@/providers/payment/payment.provider';

import { cancelUnpaidOrderIn } from './orders.cancel.service';
import {
  countPhysicalItems,
  findPaymentByRef,
  findReleasedReservations,
  lockOrder,
  markReservationsHeld,
  updateOrder,
  updatePayment,
  withSavepoint,
} from './orders.repository';
import type { PaymentRecord } from './orders.repository';
import { canMoveOrder } from './orders.status';

/** What a payment provider reports about one of our payments, from a callback or when asked. */
export type PaymentUpdate = {
  provider: 'xendit' | 'fake';
  state: PaymentState;
  /** The provider's payload, kept on the payment record. */
  raw?: Record<string, unknown>;
};

/**
 * What the update did: `paid` and `cancelled` moved the order; `revived` re-opened a cancelled
 * order whose payment came late; `refund_needed` is a late payment whose stock is gone;
 * `ignored` is a payment that isn't ours or doesn't add up; `unchanged` changed no order.
 */
export type PaymentOutcome =
  'paid' | 'revived' | 'refund_needed' | 'cancelled' | 'ignored' | 'unchanged';

type LockedOrder = { id: string; number: string };

async function markPaid(tx: Transaction, payment: PaymentRecord, update: PaymentUpdate, now: Date) {
  if (payment.status === 'paid') return;
  await updatePayment(tx, payment.id, {
    status: 'paid',
    method: update.state.method,
    paidAt: update.state.paidAt ?? now,
    ...(update.raw && { raw: update.raw as Prisma.InputJsonObject }),
  });
}

/**
 * Delivers a paid order's digital items (DIG-1, DIG-3). An order with nothing to ship is then
 * complete (DIG-4), unless the key pool ran out: it stays paid until the admin delivers the rest.
 */
async function deliverDigitalItems(tx: Transaction, order: LockedOrder, at: Date): Promise<void> {
  const files = await createDownloads(tx, order.id);
  const keys = await assignLicenseKeys(tx, order.id, at);
  if (files > 0 || keys.assigned > 0 || keys.short.length > 0) {
    await queueOrderEmail('order.digital', order.id, tx);
  }
  if (keys.low.length > 0) await queueOrderEmail('admin.low-keys', order.id, tx);
  if (keys.short.length > 0 || (await countPhysicalItems(tx, order.id)) > 0) return;
  await updateOrder(tx, order.id, { status: 'completed', completedAt: at });
  await recordAudit(tx, {
    actorId: null,
    entity: 'order',
    entityId: order.id,
    action: 'status.update',
    before: { status: 'paid' },
    after: { status: 'completed' },
  });
}

async function moveToPaid(
  tx: Transaction,
  order: LockedOrder,
  from: 'pending_payment' | 'cancelled',
  paidAt: Date,
): Promise<void> {
  await updateOrder(tx, order.id, { status: 'paid', paidAt, cancelledAt: null });
  await recordAudit(tx, {
    actorId: null,
    entity: 'order',
    entityId: order.id,
    action: 'status.update',
    before: { status: from },
    after: { status: 'paid', ...(from === 'cancelled' && { reason: 'late payment' }) },
  });
  await queueOrderEmail('order.paid', order.id, tx);
  await queueOrderEmail('admin.new-order', order.id, tx);
  await deliverDigitalItems(tx, order, paidAt);
}

/**
 * A payment that arrived after the order was cancelled and its stock given back: the order is
 * paid again if the stock can be taken again, all of it; otherwise it stays cancelled and the
 * customer must be refunded.
 */
async function revive(tx: Transaction, order: LockedOrder, paidAt: Date): Promise<PaymentOutcome> {
  const released = await findReleasedReservations(tx, order.id);
  try {
    await withSavepoint(tx, async () => {
      await takeStock(tx, released, { actorId: null, orderNumber: order.number });
      await markReservationsHeld(
        tx,
        released.map((reservation) => reservation.id),
      );
    });
  } catch (error) {
    if (!(error instanceof AppError) || error.code !== 'OUT_OF_STOCK') throw error;
    logger.error({ order: order.number }, 'paid after cancellation, stock gone: refund needed');
    return 'refund_needed';
  }
  await moveToPaid(tx, order, 'cancelled', paidAt);
  logger.warn({ order: order.number }, 'paid after cancellation: order re-opened');
  return 'revived';
}

/**
 * Applies what the provider reports about a payment, in the caller's transaction (CHK-4, CHK-5):
 * paid marks the payment and its order paid; expired or failed cancels the order and gives its
 * stock back. Safe to apply twice and in any order: each step happens only from the status
 * before it, under the order's row lock.
 */
export async function applyPaymentUpdate(
  tx: Transaction,
  update: PaymentUpdate,
  now = new Date(),
): Promise<PaymentOutcome> {
  const { state } = update;
  const payment = await findPaymentByRef(tx, update.provider, state.providerRef);
  const order = payment && (await lockOrder(tx, payment.orderId));
  if (!payment || order?.number !== state.orderNumber) {
    logger.warn({ ref: state.providerRef, order: state.orderNumber }, 'payment is not ours');
    return 'ignored';
  }
  const locked = { id: payment.orderId, number: order.number };

  if (state.status === 'paid') {
    if (state.amount !== payment.amount) {
      logger.error(
        { order: order.number, expected: String(payment.amount), paid: String(state.amount) },
        'paid amount differs from the payment',
      );
      return 'ignored';
    }
    await markPaid(tx, payment, update, now);
    const paidAt = state.paidAt ?? now;
    if (canMoveOrder(order.status, 'paid')) {
      await moveToPaid(tx, locked, 'pending_payment', paidAt);
      return 'paid';
    }
    return order.status === 'cancelled' ? revive(tx, locked, paidAt) : 'unchanged';
  }

  if (state.status === 'expired' || state.status === 'failed') {
    if (payment.status === 'pending') {
      await updatePayment(tx, payment.id, {
        status: state.status,
        ...(update.raw && { raw: update.raw as Prisma.InputJsonObject }),
      });
    }
    if (await cancelUnpaidOrderIn(tx, payment.orderId, null, now)) return 'cancelled';
  }
  return 'unchanged';
}

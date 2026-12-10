import { z } from 'zod';

import type { RefundMethod } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import type { Transaction } from '@/lib/db';
import { AppError } from '@/lib/errors/app-error';
import { logger } from '@/lib/logger';
import { recordAudit } from '@/modules/audit/audit.service';
import { returnStock } from '@/modules/products/products.stock.service';
import { getPayments } from '@/providers/payment/payment';
import type { RefundState } from '@/providers/payment/payment.provider';
import { PaymentProviderError, PaymentRefundError } from '@/providers/payment/payment.provider';

import { lockOrderByNumber } from './orders.admin.repository';
import type { AdminOrder } from './orders.admin.schemas';
import { getAdminOrder } from './orders.admin.service';
import {
  findPaidPayment,
  insertRefund,
  lockRefund,
  sumRefunds,
  updateRefund,
} from './orders.refunds.repository';
import type { PaidPayment } from './orders.refunds.repository';
import {
  findHeldReservations,
  lockOrder,
  markReservationsReleased,
  updateOrder,
} from './orders.repository';
import { canMoveOrder } from './orders.status';

export type RefundInput = {
  amount: bigint;
  reason: string;
  method: RefundMethod;
  /** A bank transfer's reference. */
  transferRef?: string;
};

/** Refunds count against the payment unless they failed. */
const COUNTED = ['pending', 'succeeded'] as const;

/** Statuses an order still has its goods in: a full refund gives their stock back. */
const NOT_SENT = new Set(['paid', 'processing']);

/**
 * Once refunds that went through give back the whole payment, the order is refunded, and an
 * order not sent yet gives its stock back.
 */
async function settleOrder(
  tx: Transaction,
  payment: PaidPayment & { orderId: string },
  actorId: string | null,
  now: Date,
) {
  const order = await lockOrder(tx, payment.orderId);
  if (!order || !canMoveOrder(order.status, 'refunded')) return;
  if ((await sumRefunds(tx, payment.id, ['succeeded'])) < payment.amount) return;
  await updateOrder(tx, payment.orderId, { status: 'refunded' });
  await recordAudit(tx, {
    actorId,
    entity: 'order',
    entityId: payment.orderId,
    action: 'status.update',
    before: { status: order.status },
    after: { status: 'refunded' },
  });
  if (!NOT_SENT.has(order.status)) return;
  const held = await findHeldReservations(tx, payment.orderId);
  await returnStock(tx, held, { actorId, orderNumber: order.number });
  await markReservationsReleased(
    tx,
    held.map((reservation) => reservation.id),
    now,
  );
}

type StartedRefund = { refundId: string; payment: PaidPayment & { orderId: string } };

/** Checks the refund fits what is left of the payment and records it, with an audit record. */
async function startRefund(
  tx: Transaction,
  number: string,
  input: RefundInput,
  actorId: string,
): Promise<StartedRefund> {
  const order = await lockOrderByNumber(tx, number);
  if (!order) throw new AppError('NOT_FOUND', 404, 'Order not found');
  const payment = await findPaidPayment(tx, order.id);
  if (!payment || !canMoveOrder(order.status, 'refunded')) {
    throw new AppError('INVALID_STATUS_TRANSITION', 409, 'Order can’t be refunded', {
      from: order.status,
      to: 'refunded',
    });
  }
  const refundable = payment.amount - (await sumRefunds(tx, payment.id, [...COUNTED]));
  if (input.amount > refundable) {
    throw new AppError('REFUND_TOO_LARGE', 409, 'More than is left to refund', {
      refundable: Number(refundable),
    });
  }
  const isManual = input.method === 'manual_bank_transfer';
  const refundId = await insertRefund(tx, {
    paymentId: payment.id,
    amount: input.amount,
    reason: input.reason,
    method: input.method,
    status: isManual ? 'succeeded' : 'pending',
    providerRef: input.transferRef ?? null,
    createdById: actorId,
  });
  await recordAudit(tx, {
    actorId,
    entity: 'order',
    entityId: order.id,
    action: 'refund.create',
    before: { refundable: Number(refundable) },
    after: { amount: Number(input.amount), method: input.method },
  });
  return { refundId, payment: { ...payment, orderId: order.id } };
}

const REFUSALS: Record<PaymentRefundError['reason'], AppError> = {
  not_supported: new AppError('REFUND_NOT_SUPPORTED', 409, 'The payment can’t be refunded here'),
  partial_not_supported: new AppError(
    'PARTIAL_REFUND_NOT_SUPPORTED',
    409,
    'The payment can only be refunded in full',
  ),
  amount_exceeded: new AppError('REFUND_TOO_LARGE', 409, 'More than the provider can refund'),
};

/** Asks the provider for the refund; a refusal or failure marks it failed and is thrown. */
async function refundAtProvider(started: StartedRefund, amount: bigint): Promise<RefundState> {
  const payments = getPayments();
  try {
    if (!payments.refund || payments.name !== started.payment.provider) {
      throw new PaymentRefundError('not_supported', 'The provider can’t refund this payment');
    }
    return await payments.refund({
      reference: started.refundId,
      providerRef: started.payment.providerRef,
      amount,
    });
  } catch (error) {
    await prisma.$transaction((tx) => updateRefund(tx, started.refundId, { status: 'failed' }));
    if (error instanceof PaymentRefundError) throw REFUSALS[error.reason];
    if (error instanceof PaymentProviderError) {
      throw new AppError('PAYMENT_PROVIDER_ERROR', 502, 'The refund failed at the provider');
    }
    throw error;
  }
}

/**
 * Gives (part of) a paid order's payment back (ADM-4): through the payment provider, or recorded
 * as paid back by bank transfer. The whole payment given back makes the order refunded.
 */
export async function refundOrder(
  number: string,
  input: RefundInput,
  actorId: string,
  now = new Date(),
): Promise<AdminOrder> {
  const started = await prisma.$transaction(async (tx) => {
    const refund = await startRefund(tx, number, input, actorId);
    if (input.method === 'manual_bank_transfer')
      await settleOrder(tx, refund.payment, actorId, now);
    return refund;
  });
  if (input.method === 'provider') {
    const state = await refundAtProvider(started, input.amount);
    await prisma.$transaction(async (tx) => {
      await updateRefund(tx, started.refundId, {
        status: state.status,
        providerRef: state.providerRef,
      });
      if (state.status === 'succeeded') await settleOrder(tx, started.payment, actorId, now);
    });
  }
  return getAdminOrder(number);
}

export type RefundOutcome = 'applied' | 'unchanged' | 'ignored';

/**
 * Applies what the provider reports about a refund later (a callback), in the caller's
 * transaction: the refund takes the provider's word, and a refund that went through may make
 * its order refunded. Safe to apply twice.
 */
export async function applyRefundUpdate(
  tx: Transaction,
  provider: 'xendit' | 'fake',
  state: RefundState,
  now = new Date(),
): Promise<RefundOutcome> {
  const refund = z.uuid().safeParse(state.reference).success
    ? await lockRefund(tx, state.reference)
    : null;
  if (refund?.payment.provider !== provider) {
    logger.warn({ ref: state.providerRef }, 'refund is not ours');
    return 'ignored';
  }
  if (refund.status === state.status) return 'unchanged';
  await updateRefund(tx, refund.id, { status: state.status, providerRef: state.providerRef });
  if (state.status === 'succeeded') {
    const payment = await findPaidPayment(tx, refund.payment.orderId);
    if (payment) await settleOrder(tx, { ...payment, orderId: refund.payment.orderId }, null, now);
  }
  return 'applied';
}

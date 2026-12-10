import type { z } from 'zod';

import type { RefundRequest, RefundState, RefundStatus } from '../payment.provider';
import {
  PaymentCallbackError,
  PaymentProviderError,
  PaymentRefundError,
} from '../payment.provider';
import { refundCallbackSchema, refundSchema } from './xendit.schemas';
import type { REFUND_STATUSES, XenditInvoice } from './xendit.schemas';

/** One call to Xendit's API, answered with what `schema` reads. */
export type XenditCall<T extends z.ZodType> = {
  method: 'GET' | 'POST';
  path: string;
  body?: unknown;
  headers?: Record<string, string>;
  schema: T;
};

type XenditRequest = <T extends z.ZodType>(call: XenditCall<T>) => Promise<z.output<T>>;

/** The Payments API version refunds are written against. */
export const XENDIT_REFUNDS_API_VERSION = '2024-11-11';

const STATUSES: Record<(typeof REFUND_STATUSES)[number], RefundStatus> = {
  PENDING: 'pending',
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
};

/** Xendit's refusals that mean "not for this payment", as our reasons. */
const REFUSALS: Record<string, PaymentRefundError['reason']> = {
  REFUND_NOT_SUPPORTED: 'not_supported',
  INELIGIBLE_TRANSACTION: 'not_supported',
  INELIGIBLE_TRANSACTION_STATUS: 'not_supported',
  PARTIAL_REFUND_NOT_SUPPORTED: 'partial_not_supported',
  PARTIAL_REFUND_COUNTS_EXCEEDED: 'partial_not_supported',
  REFUND_AMOUNT_EXCEEDED: 'amount_exceeded',
  MAXIMUM_REFUND_AMOUNT_REACHED: 'amount_exceeded',
};

function toRefundState(refund: z.output<typeof refundSchema>): RefundState {
  return {
    reference: refund.reference_id,
    providerRef: refund.refund_id,
    status: STATUSES[refund.status],
    failureCode: refund.failure_code ?? null,
  };
}

/**
 * Refunds the payment behind a paid invoice through the Payments API (`POST /v3/refunds`), which
 * names it by the invoice's `payment_id`. Virtual accounts and retail outlets can't be refunded
 * this way; Xendit says so, and so does an invoice without a payment id.
 */
export async function createRefund(
  request: XenditRequest,
  invoice: XenditInvoice,
  refund: RefundRequest,
): Promise<RefundState> {
  if (!invoice.payment_id) {
    throw new PaymentRefundError('not_supported', 'The invoice has no refundable payment');
  }
  try {
    const created = await request({
      method: 'POST',
      path: '/v3/refunds',
      headers: { 'api-version': XENDIT_REFUNDS_API_VERSION },
      body: {
        reference_id: refund.reference,
        payment_id: invoice.payment_id,
        amount: Number(refund.amount),
        reason: 'OTHERS',
        metadata: { order: invoice.external_id },
      },
      schema: refundSchema,
    });
    return toRefundState(created);
  } catch (error) {
    const reason = error instanceof PaymentProviderError && error.code && REFUSALS[error.code];
    if (reason) throw new PaymentRefundError(reason, (error as Error).message);
    throw error;
  }
}

/** Reads a refund callback, whose refund and status name the event. */
export function readRefundCallback(body: unknown): {
  eventId: string;
  type: string;
  refund: RefundState;
} {
  const callback = refundCallbackSchema.safeParse(body);
  if (!callback.success) {
    throw new PaymentCallbackError('invalid', 'Not a Xendit refund callback');
  }
  const refund = toRefundState(callback.data.data);
  return {
    eventId: `refund:${refund.providerRef}:${callback.data.data.status}`,
    type: callback.data.event,
    refund,
  };
}

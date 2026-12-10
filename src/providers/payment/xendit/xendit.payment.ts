import { createHash, timingSafeEqual } from 'node:crypto';

import type { z } from 'zod';

import type {
  CallbackRequest,
  CreatePaymentRequest,
  PaymentCallback,
  PaymentProvider,
  PaymentState,
  PaymentStatus,
  RefundCallback,
} from '../payment.provider';
import { PaymentCallbackError, PaymentProviderError } from '../payment.provider';
import { createRefund, readRefundCallback } from './xendit.refunds';
import type { XenditCall } from './xendit.refunds';
import { errorSchema, invoiceCallbackSchema, invoiceSchema } from './xendit.schemas';
import type { XenditInvoice, XenditInvoiceCallback } from './xendit.schemas';

export const XENDIT_BASE_URL = 'https://api.xendit.co';

/** Long enough for Xendit on a slow day, short enough that checkout doesn't hang. */
const TIMEOUT_MS = 15_000;

/** The header Xendit sends the account's webhook verification token in. */
export const XENDIT_CALLBACK_TOKEN_HEADER = 'x-callback-token';

export type XenditConfig = {
  secretKey: string;
  /** The webhook verification token from the Xendit dashboard; without it, callbacks are refused. */
  callbackToken?: string;
  baseUrl?: string;
  /** For tests; defaults to the global fetch. */
  fetch?: typeof fetch;
};

const STATUSES: Record<XenditInvoice['status'], PaymentStatus> = {
  PENDING: 'pending',
  PAID: 'paid',
  SETTLED: 'paid',
  EXPIRED: 'expired',
};

/** Channels Xendit writes in capitals that their brands don't (`BCA`, `OVO` and `QRIS` do). */
const CHANNEL_NAMES: Record<string, string> = {
  ALFAMART: 'Alfamart',
  INDOMARET: 'Indomaret',
  SHOPEEPAY: 'ShopeePay',
  LINKAJA: 'LinkAja',
  ASTRAPAY: 'AstraPay',
  JENIUSPAY: 'Jenius Pay',
};

/** `CREDIT_CARD` → `Credit Card`. */
const inWords = (code: string) =>
  code
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

/**
 * How the customer paid, as they'd say it: the channel (`QRIS`, `OVO`, `Alfamart`), `BCA Virtual
 * Account` for a bank transfer, or the method in words when Xendit names no channel.
 */
function methodOf(invoice: XenditInvoiceCallback): string | null {
  const { payment_method: method, payment_channel: channel } = invoice;
  if (channel && method === 'BANK_TRANSFER') return `${channel} Virtual Account`;
  if (channel)
    return CHANNEL_NAMES[channel] ?? (channel.includes('_') ? inWords(channel) : channel);
  return method ? inWords(method) : null;
}

function toPaymentState(invoice: XenditInvoice | XenditInvoiceCallback): PaymentState {
  return {
    providerRef: invoice.id,
    orderNumber: invoice.external_id,
    status: STATUSES[invoice.status],
    amount: BigInt(Math.round(invoice.amount)),
    method: methodOf(invoice),
    paidAt: invoice.paid_at ? new Date(invoice.paid_at) : null,
  };
}

function invoiceBody(request: CreatePaymentRequest) {
  return {
    external_id: request.orderNumber,
    amount: Number(request.amount),
    currency: 'IDR',
    description: request.description,
    invoice_duration: request.expiresInSeconds,
    payer_email: request.customer.email,
    customer: {
      given_names: request.customer.name,
      email: request.customer.email,
      mobile_number: request.customer.phone,
    },
    items: request.items.map((item) => ({ ...item, price: Number(item.price) })),
    fees:
      request.shippingCost > 0n ? [{ type: 'Shipping', value: Number(request.shippingCost) }] : [],
    success_redirect_url: request.returnUrl,
    failure_redirect_url: request.returnUrl,
    locale: request.locale,
  };
}

/** Compares in constant time, so the token can't be guessed from how long a refusal takes. */
function sameToken(given: string, expected: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/**
 * Reads an invoice callback. One invoice reaches each status once, and Xendit repeats a callback
 * with the same body, so the invoice and status name the event.
 */
function readInvoiceCallback(body: unknown): PaymentCallback {
  const invoice = invoiceCallbackSchema.safeParse(body);
  if (!invoice.success) {
    throw new PaymentCallbackError('invalid', 'Not a Xendit invoice callback');
  }
  return {
    eventId: `invoice:${invoice.data.id}:${invoice.data.status}`,
    type: `invoice.${invoice.data.status.toLowerCase()}`,
    payment: toPaymentState(invoice.data),
    raw: invoice.data,
  };
}

/** Reads a callback once its token matches: a refund's (it has an `event`) or an invoice's. */
function parseCallback(
  request: CallbackRequest,
  token: string | undefined,
): PaymentCallback | RefundCallback {
  const given = request.headers[XENDIT_CALLBACK_TOKEN_HEADER];
  if (!token || typeof given !== 'string' || !sameToken(given, token)) {
    throw new PaymentCallbackError('unauthenticated', 'Xendit callback token missing or wrong');
  }
  const isRefund =
    typeof request.body === 'object' && request.body !== null && 'event' in request.body;
  return isRefund ? readRefundCallback(request.body) : readInvoiceCallback(request.body);
}

/** Payments through Xendit invoices and their hosted payment page (ADR 0004). */
export function createXenditPayment(config: XenditConfig): PaymentProvider {
  const fetchFn = config.fetch ?? fetch;
  const baseUrl = config.baseUrl ?? XENDIT_BASE_URL;
  const authorization = `Basic ${Buffer.from(`${config.secretKey}:`).toString('base64')}`;

  async function request<T extends z.ZodType>(call: XenditCall<T>): Promise<z.output<T>> {
    let response: Response;
    try {
      response = await fetchFn(`${baseUrl}${call.path}`, {
        method: call.method,
        headers: { authorization, 'content-type': 'application/json', ...call.headers },
        body: call.body === undefined ? undefined : JSON.stringify(call.body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw new PaymentProviderError(`Xendit unreachable: ${(error as Error).name}`);
    }
    const json: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = errorSchema.safeParse(json).data;
      const reason = error ? `${error.error_code}: ${error.message}` : 'no message';
      throw new PaymentProviderError(
        `Xendit ${response.status} ${reason}`,
        response.status,
        error?.error_code,
      );
    }
    const parsed = call.schema.safeParse(json);
    if (!parsed.success) {
      throw new PaymentProviderError(`Xendit ${call.path}: unexpected response`, response.status);
    }
    return parsed.data;
  }

  const getInvoice = (id: string) =>
    request({
      method: 'GET',
      path: `/v2/invoices/${encodeURIComponent(id)}`,
      schema: invoiceSchema,
    });

  return {
    name: 'xendit',
    async createPayment(paymentRequest) {
      const invoice = await request({
        method: 'POST',
        path: '/v2/invoices',
        body: invoiceBody(paymentRequest),
        schema: invoiceSchema,
      });
      return {
        providerRef: invoice.id,
        checkoutUrl: invoice.invoice_url,
        expiresAt: new Date(invoice.expiry_date),
      };
    },
    async getPayment(providerRef) {
      return toPaymentState(await getInvoice(providerRef));
    },
    parseCallback(callbackRequest) {
      return parseCallback(callbackRequest, config.callbackToken);
    },
    async refund(refundRequest) {
      const invoice = await getInvoice(refundRequest.providerRef);
      return createRefund(request, invoice, refundRequest);
    },
  };
}

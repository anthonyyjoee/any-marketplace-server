import type {
  CreatePaymentRequest,
  PaymentProvider,
  PaymentState,
  PaymentStatus,
} from '../payment.provider';
import { PaymentProviderError } from '../payment.provider';
import { errorSchema, invoiceSchema } from './xendit.schemas';
import type { XenditInvoice } from './xendit.schemas';

export const XENDIT_BASE_URL = 'https://api.xendit.co';

/** Long enough for Xendit on a slow day, short enough that checkout doesn't hang. */
const TIMEOUT_MS = 15_000;

export type XenditConfig = {
  secretKey: string;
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

/** Xendit returns payment channels in capitals (`BCA`, `QRIS`); the method only when it differs. */
function methodOf(invoice: XenditInvoice): string | null {
  const parts = [invoice.payment_method, invoice.payment_channel].filter(Boolean);
  return parts.length > 0 ? [...new Set(parts)].join(' ') : null;
}

function toPaymentState(invoice: XenditInvoice): PaymentState {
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

/** Payments through Xendit invoices and their hosted payment page (ADR 0004). */
export function createXenditPayment(config: XenditConfig): PaymentProvider {
  const fetchFn = config.fetch ?? fetch;
  const baseUrl = config.baseUrl ?? XENDIT_BASE_URL;
  const authorization = `Basic ${Buffer.from(`${config.secretKey}:`).toString('base64')}`;

  async function request(method: 'GET' | 'POST', path: string, body?: unknown) {
    let response: Response;
    try {
      response = await fetchFn(`${baseUrl}${path}`, {
        method,
        headers: { authorization, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw new PaymentProviderError(`Xendit unreachable: ${(error as Error).name}`);
    }
    const json: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = errorSchema.safeParse(json).data;
      const reason = error ? `${error.error_code}: ${error.message}` : 'no message';
      throw new PaymentProviderError(`Xendit ${response.status} ${reason}`, response.status);
    }
    const invoice = invoiceSchema.safeParse(json);
    if (!invoice.success) {
      throw new PaymentProviderError(`Xendit ${path}: unexpected response`, response.status);
    }
    return invoice.data;
  }

  return {
    name: 'xendit',
    async createPayment(paymentRequest) {
      const invoice = await request('POST', '/v2/invoices', invoiceBody(paymentRequest));
      return {
        providerRef: invoice.id,
        checkoutUrl: invoice.invoice_url,
        expiresAt: new Date(invoice.expiry_date),
      };
    },
    async getPayment(providerRef) {
      return toPaymentState(
        await request('GET', `/v2/invoices/${encodeURIComponent(providerRef)}`),
      );
    },
  };
}

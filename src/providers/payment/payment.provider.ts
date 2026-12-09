export type PaymentStatus = 'pending' | 'paid' | 'expired' | 'failed';

export type CreatePaymentRequest = {
  /** Our order number; the provider keeps it as its external id. */
  orderNumber: string;
  /** Whole rupiah; what the customer pays. */
  amount: bigint;
  description: string;
  customer: { name: string; email: string; phone: string };
  /** What the payment page lists; with `shippingCost` they add up to `amount`. */
  items: { name: string; quantity: number; price: bigint }[];
  shippingCost: bigint;
  expiresInSeconds: number;
  /** Where the payment page sends the customer back, paid or not. */
  returnUrl: string;
  locale: 'id' | 'en';
};

export type CreatedPayment = {
  /** The provider's id for the payment, e.g. a Xendit invoice id. */
  providerRef: string;
  /** The provider's hosted payment page. */
  checkoutUrl: string;
  expiresAt: Date;
};

export type PaymentState = {
  providerRef: string;
  orderNumber: string;
  status: PaymentStatus;
  amount: bigint;
  /** What the customer paid with (QRIS, BCA virtual account, …), once paid. */
  method: string | null;
  paidAt: Date | null;
};

/** A callback as it reached the API: its headers (names in lower case) and parsed JSON body. */
export type CallbackRequest = {
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
};

/** A callback checked to come from the provider, with what it says about a payment. */
export type PaymentCallback = {
  /** The same for every delivery of one event, so an event delivered twice is handled once. */
  eventId: string;
  /** The provider's kind of event, e.g. `invoice.paid`. */
  type: string;
  payment: PaymentState;
  /** The body as received, to keep on the payment record. */
  raw: Record<string, unknown>;
};

/**
 * Takes payments through an outside service (CHK-6). The order code talks to Xendit only through
 * this, so another provider such as Midtrans needs only a new implementation.
 */
export type PaymentProvider = {
  name: 'xendit' | 'fake';
  createPayment(request: CreatePaymentRequest): Promise<CreatedPayment>;
  getPayment(providerRef: string): Promise<PaymentState>;
  /**
   * Checks a callback really comes from the provider and reads it (CHK-4); throws
   * PaymentCallbackError when it doesn't. Absent when the provider sends no callbacks.
   */
  parseCallback?(request: CallbackRequest): PaymentCallback;
};

/** The provider failed or answered with something unexpected. */
export class PaymentProviderError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'PaymentProviderError';
  }
}

/** A callback that isn't from the provider (`unauthenticated`) or that it wouldn't send. */
export class PaymentCallbackError extends Error {
  constructor(
    readonly reason: 'unauthenticated' | 'invalid',
    message: string,
  ) {
    super(message);
    this.name = 'PaymentCallbackError';
  }
}

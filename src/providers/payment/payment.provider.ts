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

export type RefundStatus = 'pending' | 'succeeded' | 'failed';

export type RefundRequest = {
  /** Our id for the refund. The provider keeps it, so its callbacks name it and a retry is safe. */
  reference: string;
  /** The refunded payment's provider ref, e.g. a Xendit invoice id. */
  providerRef: string;
  /** Whole rupiah; less than the payment for a partial refund. */
  amount: bigint;
};

export type RefundState = {
  reference: string;
  /** The provider's id for the refund. */
  providerRef: string;
  /** Pending refunds settle later, through a callback. */
  status: RefundStatus;
  /** The provider's reason when it failed. */
  failureCode: string | null;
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

/** A callback checked to come from the provider, with what it says about a refund. */
export type RefundCallback = {
  eventId: string;
  type: string;
  refund: RefundState;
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
  parseCallback?(request: CallbackRequest): PaymentCallback | RefundCallback;
  /**
   * Gives (part of) a payment back to the customer, the way they paid. Throws PaymentRefundError
   * when the provider can't for this payment. Absent when the provider can't refund at all.
   */
  refund?(request: RefundRequest): Promise<RefundState>;
};

/** The provider failed or answered with something unexpected. */
export class PaymentProviderError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    /** The provider's own error code, when it gave one. */
    readonly code?: string,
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

/**
 * The provider can't refund this payment: not through how it was paid (`not_supported`, e.g. a
 * virtual account), not in part (`partial_not_supported`), or not that much (`amount_exceeded`).
 */
export class PaymentRefundError extends Error {
  constructor(
    readonly reason: 'not_supported' | 'partial_not_supported' | 'amount_exceeded',
    message: string,
  ) {
    super(message);
    this.name = 'PaymentRefundError';
  }
}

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

/**
 * Takes payments through an outside service (CHK-6). The order code talks to Xendit only through
 * this, so another provider such as Midtrans needs only a new implementation.
 */
export type PaymentProvider = {
  name: 'xendit' | 'fake';
  createPayment(request: CreatePaymentRequest): Promise<CreatedPayment>;
  getPayment(providerRef: string): Promise<PaymentState>;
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

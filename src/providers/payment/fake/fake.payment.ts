import { randomUUID } from 'node:crypto';

import type {
  CreatePaymentRequest,
  PaymentProvider,
  PaymentState,
  RefundRequest,
} from '../payment.provider';
import { PaymentProviderError } from '../payment.provider';

export type FakePayment = PaymentProvider & {
  /** Every payment created, by provider ref. */
  payments: Map<string, PaymentState & { request: CreatePaymentRequest }>;
  /** Marks a payment paid, as if the customer paid on the payment page. */
  pay(providerRef: string, method?: string): void;
  /** Marks a payment expired, as if the customer never paid. */
  expire(providerRef: string): void;
  /** Every refund asked for; each goes through at once. */
  refunds: RefundRequest[];
};

export type FakePaymentOptions = {
  /** The page to pay a payment on; without it the customer goes straight back to the store. */
  pageUrl?: (providerRef: string) => string;
};

/**
 * Payments without an outside service, for development and tests. Its "payment page" is the
 * return URL itself, so the customer comes straight back to a pending order, unless `pageUrl`
 * gives one (the API's own page on local runs).
 */
export function createFakePayment(options: FakePaymentOptions = {}): FakePayment {
  const payments: FakePayment['payments'] = new Map();
  const refunds: RefundRequest[] = [];
  const find = (providerRef: string) => {
    const payment = payments.get(providerRef);
    if (!payment) throw new PaymentProviderError(`No fake payment ${providerRef}`, 404);
    return payment;
  };

  return {
    name: 'fake',
    payments,
    refunds,
    createPayment(request) {
      const providerRef = `fake-${randomUUID()}`;
      const expiresAt = new Date(Date.now() + request.expiresInSeconds * 1000);
      payments.set(providerRef, {
        providerRef,
        orderNumber: request.orderNumber,
        status: 'pending',
        amount: request.amount,
        method: null,
        paidAt: null,
        request,
      });
      const checkoutUrl = options.pageUrl ? options.pageUrl(providerRef) : request.returnUrl;
      return Promise.resolve({ providerRef, checkoutUrl, expiresAt });
    },
    getPayment(providerRef) {
      const payment = payments.get(providerRef);
      if (!payment) {
        return Promise.reject(new PaymentProviderError(`No fake payment ${providerRef}`, 404));
      }
      const { orderNumber, status, amount, method, paidAt } = payment;
      return Promise.resolve({ providerRef, orderNumber, status, amount, method, paidAt });
    },
    pay(providerRef, method = 'QRIS') {
      Object.assign(find(providerRef), { status: 'paid', method, paidAt: new Date() });
    },
    expire(providerRef) {
      Object.assign(find(providerRef), { status: 'expired' });
    },
    refund(request) {
      refunds.push(request);
      return Promise.resolve({
        reference: request.reference,
        providerRef: `fake-refund-${randomUUID()}`,
        status: 'succeeded',
        failureCode: null,
      });
    },
  };
}

/** Whether the app's provider is the fake one, which tests and local runs can pay directly. */
export function isFakePayment(payments: PaymentProvider): payments is FakePayment {
  return payments.name === 'fake' && 'pay' in payments;
}

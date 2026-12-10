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
  /** Every refund asked for; each goes through at once. */
  refunds: RefundRequest[];
};

/**
 * Payments without an outside service, for development and tests. Its "payment page" is the
 * return URL itself, so the customer comes straight back to a pending order.
 */
export function createFakePayment(): FakePayment {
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
      return Promise.resolve({ providerRef, checkoutUrl: request.returnUrl, expiresAt });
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

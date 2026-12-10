import { env } from '@/config/env';

import { createFakePayment } from './fake/fake.payment';
import type { PaymentProvider } from './payment.provider';
import { createXenditPayment } from './xendit/xendit.payment';

let provider: PaymentProvider | undefined;

/** Where the API serves its page for paying fake payments. */
export const FAKE_PAYMENT_PAGE_PATH = '/dev/fake-payments';

/**
 * Local runs with the fake provider get a page to pay or expire a payment on, standing in for
 * Xendit's; tests and deployments don't.
 */
export function hasFakePaymentPage(): boolean {
  return env.PAYMENT_PROVIDER === 'fake' && env.NODE_ENV === 'development';
}

/** The app's payment provider, chosen by `PAYMENT_PROVIDER` and created on first use. */
export function getPayments(): PaymentProvider {
  provider ??=
    env.PAYMENT_PROVIDER === 'xendit' && env.XENDIT_SECRET_KEY
      ? createXenditPayment({
          secretKey: env.XENDIT_SECRET_KEY,
          callbackToken: env.XENDIT_CALLBACK_TOKEN,
        })
      : createFakePayment(
          hasFakePaymentPage()
            ? { pageUrl: (ref) => `${env.API_URL}${FAKE_PAYMENT_PAGE_PATH}/${ref}` }
            : {},
        );
  return provider;
}

/** Replaces the provider, for tests. */
export function setPayments(payments: PaymentProvider | undefined): void {
  provider = payments;
}

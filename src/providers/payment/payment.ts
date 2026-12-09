import { env } from '@/config/env';

import { createFakePayment } from './fake/fake.payment';
import type { PaymentProvider } from './payment.provider';
import { createXenditPayment } from './xendit/xendit.payment';

let provider: PaymentProvider | undefined;

/** The app's payment provider, chosen by `PAYMENT_PROVIDER` and created on first use. */
export function getPayments(): PaymentProvider {
  provider ??=
    env.PAYMENT_PROVIDER === 'xendit' && env.XENDIT_SECRET_KEY
      ? createXenditPayment({
          secretKey: env.XENDIT_SECRET_KEY,
          callbackToken: env.XENDIT_CALLBACK_TOKEN,
        })
      : createFakePayment();
  return provider;
}

/** Replaces the provider, for tests. */
export function setPayments(payments: PaymentProvider | undefined): void {
  provider = payments;
}

import { env } from '@/config/env';

import type { EmailProvider } from './email.provider';
import { createFakeEmail } from './fake/fake.email';
import { createResendEmail } from './resend/resend.email';

let provider: EmailProvider | undefined;

/** The app's email provider, chosen by `EMAIL_PROVIDER` and created on first use. */
export function getEmail(): EmailProvider {
  provider ??=
    env.EMAIL_PROVIDER === 'resend' && env.RESEND_API_KEY && env.EMAIL_FROM
      ? createResendEmail({ apiKey: env.RESEND_API_KEY, from: env.EMAIL_FROM })
      : createFakeEmail();
  return provider;
}

/** Replaces the provider, for tests. */
export function setEmail(email: EmailProvider | undefined): void {
  provider = email;
}

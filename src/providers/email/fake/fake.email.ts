import { randomUUID } from 'node:crypto';

import type { EmailMessage, EmailProvider } from '../email.provider';

export type FakeEmail = EmailProvider & {
  /** Every email sent, in order, with the key it was sent under. */
  sent: (EmailMessage & { id: string; idempotencyKey: string })[];
};

/**
 * Email without an outside service, for development and tests: it keeps what was sent and, like
 * Resend, sends an email once per idempotency key.
 */
export function createFakeEmail(): FakeEmail {
  const sent: FakeEmail['sent'] = [];
  return {
    name: 'fake',
    senderAddress: null,
    sent,
    send(message, { idempotencyKey }) {
      const earlier = sent.find((email) => email.idempotencyKey === idempotencyKey);
      if (earlier) return Promise.resolve({ id: earlier.id });
      const id = randomUUID();
      sent.push({ ...message, id, idempotencyKey });
      return Promise.resolve({ id });
    },
  };
}

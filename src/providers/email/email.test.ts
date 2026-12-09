import { afterEach, describe, expect, it } from 'vitest';

import { getEmail, setEmail } from './email';
import { createFakeEmail } from './fake/fake.email';

afterEach(() => {
  setEmail(undefined);
});

const message = { to: ['b@example.com'], subject: 'Hi', html: '<p>Hi</p>', text: 'Hi' };

describe('getEmail', () => {
  it('uses the fake provider unless Resend is configured, once', () => {
    const email = getEmail();

    expect(email.name).toBe('fake');
    expect(getEmail()).toBe(email);
  });
});

describe('fake email', () => {
  it('keeps what was sent, once per idempotency key', async () => {
    const email = createFakeEmail();

    const first = await email.send(message, { idempotencyKey: 'job-1' });
    const again = await email.send(message, { idempotencyKey: 'job-1' });
    await email.send(message, { idempotencyKey: 'job-2' });

    expect(again).toEqual(first);
    expect(email.sent.map((sent) => sent.idempotencyKey)).toEqual(['job-1', 'job-2']);
  });
});

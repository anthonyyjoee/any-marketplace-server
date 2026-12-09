import { afterEach, describe, expect, it, vi } from 'vitest';

import { setEmail } from '@/providers/email/email';
import { createFakeEmail } from '@/providers/email/fake/fake.email';

import { queueEmail, sendQueuedEmail } from './emails.service';

const queue = vi.hoisted(() => ({ enqueue: vi.fn() }));

vi.mock('@/jobs/queue', () => queue);

const email = { to: ['b@example.com'], subject: 'Hi', html: '<p>Hi</p>', text: 'Hi' };

afterEach(() => {
  setEmail(undefined);
  vi.resetAllMocks();
});

describe('queueEmail', () => {
  it('queues the email in the given transaction, replies going to the store', async () => {
    const tx = { tx: true } as never;

    await queueEmail(email, tx);

    expect(queue.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'emails.send' }),
      { ...email, replyTo: 'halo@example.com' },
      { tx },
    );
  });
});

describe('sendQueuedEmail', () => {
  it('sends once per job, however often the job runs', async () => {
    const fake = createFakeEmail();
    setEmail(fake);

    await sendQueuedEmail(email, 'job-1');
    await sendQueuedEmail(email, 'job-1');

    expect(fake.sent).toHaveLength(1);
    expect(fake.sent[0]).toMatchObject({ ...email, idempotencyKey: 'email-job-1' });
  });
});

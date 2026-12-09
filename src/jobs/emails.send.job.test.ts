import { describe, expect, it, vi } from 'vitest';

import { jobs } from '.';
import { sendEmailJob } from './emails.send.job';

const emails = vi.hoisted(() => ({ sendQueuedEmail: vi.fn() }));

vi.mock('@/modules/emails/emails.service', () => emails);

describe('emails.send', () => {
  it('is registered and retried with backoff', () => {
    expect(jobs).toContain(sendEmailJob);
    expect(sendEmailJob.retry).toEqual({ limit: 5, backoff: true });
  });

  it('sends the email under its job id', async () => {
    const email = { to: ['b@example.com'], subject: 'Hi', html: '<p>Hi</p>', text: 'Hi' };

    await sendEmailJob.handler(email, { jobId: 'job-1' });

    expect(emails.sendQueuedEmail).toHaveBeenCalledWith(email, 'job-1');
  });
});

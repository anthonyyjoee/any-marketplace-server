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
    const email = {
      template: 'order.paid' as const,
      orderId: '0b6f7a52-6a6e-4f39-9b1f-0b2f8c1d2e3f',
    };

    await sendEmailJob.handler(email, { jobId: 'job-1' });

    expect(emails.sendQueuedEmail).toHaveBeenCalledWith(email, 'job-1');
  });
});

import { describe, expect, it, vi } from 'vitest';

import { jobs } from '.';
import { releaseExpiredOrdersJob } from './orders.release-expired.job';

const expiry = vi.hoisted(() => ({ releaseExpiredOrders: vi.fn() }));

vi.mock('@/modules/orders/orders.expiry.service', () => expiry);

describe('orders.release-expired', () => {
  it('is registered and runs every minute', () => {
    expect(jobs).toContain(releaseExpiredOrdersJob);
    expect(releaseExpiredOrdersJob.cron).toBe('* * * * *');
  });

  it('releases expired orders', async () => {
    await releaseExpiredOrdersJob.handler({}, { jobId: 'job-1' });

    expect(expiry.releaseExpiredOrders).toHaveBeenCalled();
  });
});

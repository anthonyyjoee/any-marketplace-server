import { describe, expect, it, vi } from 'vitest';

import { jobs } from '.';
import { completeShippedOrdersJob } from './orders.complete-shipped.job';

const completion = vi.hoisted(() => ({ completeShippedOrders: vi.fn() }));

vi.mock('@/modules/orders/orders.completion.service', () => completion);

describe('orders.complete-shipped', () => {
  it('is registered and runs every day at 03:00', () => {
    expect(jobs).toContain(completeShippedOrdersJob);
    expect(completeShippedOrdersJob.cron).toBe('0 3 * * *');
  });

  it('completes shipped orders', async () => {
    await completeShippedOrdersJob.handler({}, { jobId: 'job-1' });

    expect(completion.completeShippedOrders).toHaveBeenCalled();
  });
});

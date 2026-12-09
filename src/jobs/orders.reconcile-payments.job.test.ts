import { describe, expect, it, vi } from 'vitest';

import { jobs } from '.';
import { reconcilePaymentsJob } from './orders.reconcile-payments.job';

const reconcile = vi.hoisted(() => ({ reconcilePendingPayments: vi.fn() }));

vi.mock('@/modules/orders/orders.reconcile.service', () => reconcile);

describe('orders.reconcile-payments', () => {
  it('is registered and runs every 5 minutes', () => {
    expect(jobs).toContain(reconcilePaymentsJob);
    expect(reconcilePaymentsJob.cron).toBe('*/5 * * * *');
  });

  it('reconciles pending payments', async () => {
    await reconcilePaymentsJob.handler({}, { jobId: 'job-1' });

    expect(reconcile.reconcilePendingPayments).toHaveBeenCalled();
  });
});

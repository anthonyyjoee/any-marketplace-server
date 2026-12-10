import { describe, expect, it, vi } from 'vitest';

import { jobs } from '.';
import { resetDemoJob } from './demo.reset.job';

const demo = vi.hoisted(() => ({ resetDemoData: vi.fn() }));

vi.mock('@/modules/demo/demo.service', () => demo);

describe('demo.reset', () => {
  it('is registered and runs every night at 03:30', () => {
    expect(jobs).toContain(resetDemoJob);
    expect(resetDemoJob.cron).toBe('30 3 * * *');
  });

  it('resets the demo', async () => {
    await resetDemoJob.handler({}, { jobId: 'job-1' });

    expect(demo.resetDemoData).toHaveBeenCalled();
  });
});

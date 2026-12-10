import { describe, expect, it } from 'vitest';

import { jakartaDayStart, jakartaDaysAgo } from './store-time';

describe('jakartaDayStart', () => {
  it('is midnight in Jakarta, 17:00 UTC the day before', () => {
    expect(jakartaDayStart('2026-12-10').toISOString()).toBe('2026-12-09T17:00:00.000Z');
  });
});

describe('jakartaDaysAgo', () => {
  it('counts from the Jakarta day, which starts 7 hours before the UTC one', () => {
    // 00:30 on 11 December in Jakarta.
    const now = new Date('2026-12-10T17:30:00Z');

    expect(jakartaDaysAgo(now, 0).toISOString()).toBe('2026-12-10T17:00:00.000Z');
    expect(jakartaDaysAgo(now, 6).toISOString()).toBe('2026-12-04T17:00:00.000Z');
  });

  it('stays on the same day until Jakarta midnight', () => {
    // 23:59 on 10 December in Jakarta.
    expect(jakartaDaysAgo(new Date('2026-12-10T16:59:00Z'), 0).toISOString()).toBe(
      '2026-12-09T17:00:00.000Z',
    );
  });
});

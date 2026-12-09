import { describe, expect, it } from 'vitest';

import { nextOrderNumber, orderNumberPrefix } from './orders.numbers';

describe('orderNumberPrefix', () => {
  it('uses the date in Jakarta, already the next day at 17:00 UTC', () => {
    expect(orderNumberPrefix(new Date('2026-12-09T16:59:59Z'))).toBe('INV-20261209-');
    expect(orderNumberPrefix(new Date('2026-12-09T17:00:00Z'))).toBe('INV-20261210-');
  });
});

describe('nextOrderNumber', () => {
  it('starts each day at 0001', () => {
    expect(nextOrderNumber('INV-20261210-', null)).toBe('INV-20261210-0001');
  });

  it('follows the day last number, past 9999 too', () => {
    expect(nextOrderNumber('INV-20261210-', 'INV-20261210-0041')).toBe('INV-20261210-0042');
    expect(nextOrderNumber('INV-20261210-', 'INV-20261210-9999')).toBe('INV-20261210-10000');
  });
});

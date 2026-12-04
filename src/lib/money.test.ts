import { describe, expect, it } from 'vitest';

import { fromApiAmount, toApiAmount } from './money';

describe('toApiAmount', () => {
  it('returns the same number of rupiah when the amount is safe', () => {
    const amount = 150_000n;

    const result = toApiAmount(amount);

    expect(result).toBe(150_000);
  });

  it('throws when the amount is beyond the safe integer range', () => {
    const amount = BigInt(Number.MAX_SAFE_INTEGER) + 1n;

    expect(() => toApiAmount(amount)).toThrow(RangeError);
  });
});

describe('fromApiAmount', () => {
  it('returns a bigint when the amount is a whole number', () => {
    expect(fromApiAmount(25_000)).toBe(25_000n);
  });

  it('throws when the amount has a fraction', () => {
    expect(() => fromApiAmount(10.5)).toThrow(RangeError);
  });
});

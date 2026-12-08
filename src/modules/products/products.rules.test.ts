import { describe, expect, it } from 'vitest';

import { variantProblems } from './products.rules';

const ok = { price: 85_000, compareAtPrice: null, weightG: 250 };

describe('variantProblems', () => {
  it('finds nothing wrong with a priced, weighed physical variant', () => {
    expect(variantProblems('physical', ok, 'body.variant')).toEqual([]);
  });

  it('requires a weight on physical variants only', () => {
    const weightless = { ...ok, weightG: null };

    expect(variantProblems('physical', weightless, 'body.variant')).toEqual([
      { path: 'body.variant.weightG', message: 'Physical products need a weight' },
    ]);
    expect(variantProblems('digital', weightless, 'body.variant')).toEqual([]);
  });

  it('requires the compare-at price to be above the price', () => {
    expect(variantProblems('physical', { ...ok, compareAtPrice: 85_000 }, 'body.variant')).toEqual([
      {
        path: 'body.variant.compareAtPrice',
        message: 'Compare-at price must be higher than the price',
      },
    ]);
  });
});

import { describe, expect, it } from 'vitest';

import {
  closestVariant,
  combinations,
  numberedSku,
  planVariants,
  variantSku,
} from './products.variants';
import type { OptionValues, ProductOption } from './products.variants';

const label = (text: string) => ({ id: text, en: text });
const option = (key: string, values: string[]): ProductOption => ({
  key,
  name: label(key),
  values: values.map((value) => ({ key: value, label: label(value) })),
});
const variant = (id: string, optionValues: OptionValues) => ({ id, optionValues });

describe('combinations', () => {
  it('is a single empty combination without options', () => {
    expect(combinations([])).toEqual([{}]);
  });

  it('crosses every value, the first option changing slowest', () => {
    expect(
      combinations([option('size', ['250g', '500g']), option('grind', ['whole', 'ground'])]),
    ).toEqual([
      { size: '250g', grind: 'whole' },
      { size: '250g', grind: 'ground' },
      { size: '500g', grind: 'whole' },
      { size: '500g', grind: 'ground' },
    ]);
  });
});

describe('planVariants', () => {
  it('turns the single variant into the first combination when options are added', () => {
    const only = variant('a', {});

    const plan = planVariants([only], combinations([option('size', ['250g', '500g'])]));

    expect(plan.keep).toEqual([{ variant: only, optionValues: { size: '250g' }, sort: 0 }]);
    expect(plan.create).toEqual([{ optionValues: { size: '500g' }, sort: 1 }]);
    expect(plan.remove).toEqual([]);
  });

  it('keeps exact matches even when another variant would also fit', () => {
    const loose = variant('loose', {});
    const exact = variant('exact', { size: '500g' });

    const plan = planVariants([loose, exact], [{ size: '500g' }]);

    expect(plan.keep.map((kept) => kept.variant.id)).toEqual(['exact']);
    expect(plan.remove).toEqual([loose]);
  });

  it('extends existing variants when a second option is added', () => {
    const small = variant('small', { size: '250g' });
    const large = variant('large', { size: '500g' });

    const plan = planVariants(
      [small, large],
      combinations([option('size', ['250g', '500g']), option('grind', ['whole', 'ground'])]),
    );

    expect(plan.keep).toEqual([
      { variant: small, optionValues: { size: '250g', grind: 'whole' }, sort: 0 },
      { variant: large, optionValues: { size: '500g', grind: 'whole' }, sort: 2 },
    ]);
    expect(plan.create.map((created) => created.sort)).toEqual([1, 3]);
  });

  it('treats an option key named like an object property as plain data', () => {
    const odd = variant('odd', { constructor: 'red' });

    const plan = planVariants([odd], [{ constructor: 'red' }]);

    expect(plan.keep.map((kept) => kept.variant.id)).toEqual(['odd']);
  });

  it('removes variants whose value was dropped', () => {
    const kept = variant('kept', { size: '250g' });
    const dropped = variant('dropped', { size: '1kg' });

    const plan = planVariants([kept, dropped], [{ size: '250g' }]);

    expect(plan.remove).toEqual([dropped]);
  });
});

describe('variantSku', () => {
  it('joins the base and value keys in upper case', () => {
    expect(variantSku('gayo', { size: '500g', grind: 'ground' }, 64)).toBe('GAYO-500G-GROUND');
  });

  it('turns other characters into single dashes and respects the length', () => {
    expect(variantSku('kopi gayo!', { size: '1 kg' }, 64)).toBe('KOPI-GAYO-1-KG');
    expect(variantSku('kopi-arabika-gayo', { size: '250g' }, 10)).toBe('KOPI-ARABI');
  });
});

describe('closestVariant', () => {
  const candidates = [
    { variant: 'small-whole', optionValues: { size: '250g', grind: 'whole' } },
    { variant: 'large-whole', optionValues: { size: '500g', grind: 'whole' } },
  ];

  it('picks the variant sharing the most values', () => {
    expect(closestVariant({ size: '500g', grind: 'ground' }, candidates)).toBe('large-whole');
  });

  it('picks the first one on a tie, and nothing without candidates', () => {
    expect(closestVariant({ size: '1kg', grind: 'ground' }, candidates)).toBe('small-whole');
    expect(closestVariant({ size: '1kg' }, [])).toBeUndefined();
  });
});

describe('numberedSku', () => {
  it('keeps the base on the first try and numbers later ones', () => {
    expect(numberedSku('GAYO-500G', 1, 64)).toBe('GAYO-500G');
    expect(numberedSku('GAYO-500G', 2, 64)).toBe('GAYO-500G-2');
  });

  it('shortens the base so the number fits', () => {
    expect(numberedSku('GAYO-500G', 12, 9)).toBe('GAYO-5-12');
    expect(numberedSku('GAYO-500G', 3, 7)).toBe('GAYO-3');
  });
});

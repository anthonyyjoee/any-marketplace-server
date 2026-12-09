import type { Localized } from '@/lib/localized';
import type { ValidationIssue } from '@/lib/validate';

export type OptionValue = { key: string; label: Localized };
export type ProductOption = {
  key: string;
  name: Localized;
  values: OptionValue[];
  /** False when every value draws from the same stock (a grind); unset counts as true. */
  splitsStock?: boolean;
};
/** One value key per option key, e.g. `{ size: '500g', grind: 'whole' }`; `{}` without options. */
export type OptionValues = Record<string, string>;

/** Every combination of option values, in option order (the first option changes slowest). */
export function combinations(options: ProductOption[]): OptionValues[] {
  return options.reduce<OptionValues[]>(
    (combos, option) =>
      combos.flatMap((combo) =>
        // Keys come from the admin, so the object is built from entries: each key is only ever
        // an own property, whatever its name.
        option.values.map((value) =>
          Object.fromEntries([...Object.entries(combo), [option.key, value.key]]),
        ),
      ),
    [{}],
  );
}

// Object.hasOwn, not `in`: a key such as `constructor` is valid and `in` would find it on any object.
function shares(a: OptionValues, b: OptionValues, key: string): boolean {
  return Object.hasOwn(b, key) && a[key] === b[key];
}

function isSame(a: OptionValues, b: OptionValues): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => shares(a, b, key));
}

/** True when the two agree on every option they both have (`{}` agrees with anything). */
function agrees(a: OptionValues, b: OptionValues): boolean {
  return Object.keys(a).every((key) => !Object.hasOwn(b, key) || a[key] === b[key]);
}

export type VariantPlan<V> = {
  /** Existing variants that stay, with the combination they now stand for, in order. */
  keep: { variant: V; optionValues: OptionValues; sort: number }[];
  /** Combinations no existing variant covers. */
  create: { optionValues: OptionValues; sort: number }[];
  /** Existing variants whose combination is gone. */
  remove: V[];
};

/**
 * Matches existing variants to the new combinations so their SKU, price and stock survive an
 * options change: an exact match first, then a variant that agrees on the options both have
 * (adding an option extends the existing variants, removing one folds them together). Each
 * variant is used once; the rest are removed.
 */
export function planVariants<V extends { optionValues: OptionValues }>(
  existing: V[],
  combos: OptionValues[],
): VariantPlan<V> {
  const unused = new Set(existing);
  const matched = new Map<number, V>();
  const take = (index: number, test: (variant: V) => boolean): void => {
    const variant = [...unused].find(test);
    if (variant === undefined) return;
    unused.delete(variant);
    matched.set(index, variant);
  };

  combos.forEach((combo, index) => take(index, (variant) => isSame(variant.optionValues, combo)));
  combos.forEach((combo, index) => {
    if (!matched.has(index)) take(index, (variant) => agrees(variant.optionValues, combo));
  });

  const plan: VariantPlan<V> = { keep: [], create: [], remove: [...unused] };
  combos.forEach((optionValues, sort) => {
    const variant = matched.get(sort);
    if (variant) plan.keep.push({ variant, optionValues, sort });
    else plan.create.push({ optionValues, sort });
  });
  return plan;
}

const SKU_PART = /[^A-Z0-9]+/g;

/** A SKU for a new variant: the base and the value keys, e.g. `GAYO-500G-GROUND`. */
export function variantSku(base: string, optionValues: OptionValues, maxLength: number): string {
  const parts = [base, ...Object.values(optionValues)].map((part) =>
    part
      .toUpperCase()
      .replace(SKU_PART, '-')
      .replace(/^-+|-+$/g, ''),
  );
  return parts.filter(Boolean).join('-').slice(0, maxLength).replace(/-+$/, '');
}

/**
 * The variant a new combination copies its price and weight from: the one sharing the most option
 * values with it (500g-ground copies 500g-whole), the first one on a tie.
 */
export function closestVariant<V>(
  optionValues: OptionValues,
  candidates: { variant: V; optionValues: OptionValues }[],
): V | undefined {
  let best: { variant: V; score: number } | undefined;
  for (const candidate of candidates) {
    const score = Object.keys(optionValues).filter((key) =>
      shares(optionValues, candidate.optionValues, key),
    ).length;
    if (!best || score > best.score) best = { variant: candidate.variant, score };
  }
  return best?.variant;
}

/** The SKU for the nth try: `base`, then `base-2`, `base-3`…, kept within the length limit. */
export function numberedSku(base: string, attempt: number, maxLength: number): string {
  if (attempt === 1) return base;
  const suffix = `-${attempt}`;
  return `${base.slice(0, maxLength - suffix.length).replace(/-+$/, '')}${suffix}`;
}

export type MatchedVariant<V> = { variant: V; index: number; sort: number };

/**
 * Puts the variants a new product is created with in combination order, or says what is wrong:
 * each combination of the options needs exactly one variant. `index` is the variant's position in
 * the request, for error paths.
 */
export function matchCombinations<V extends { optionValues: OptionValues }>(
  options: ProductOption[],
  variants: V[],
): { variants: MatchedVariant<V>[] } | { issue: ValidationIssue } {
  const combos = combinations(options);
  const matched: MatchedVariant<V>[] = [];
  for (const [index, variant] of variants.entries()) {
    const path = `body.variants.${index}.optionValues`;
    const sort = combos.findIndex((combo) => isSame(combo, variant.optionValues));
    if (sort === -1) return { issue: { path, message: 'Not a combination of the options' } };
    if (matched.some((other) => other.sort === sort)) {
      return { issue: { path, message: 'Another variant has this combination' } };
    }
    matched.push({ variant, index, sort });
  }
  if (matched.length < combos.length) {
    const message = `Each of the ${combos.length} combinations needs a variant`;
    return { issue: { path: 'body.variants', message } };
  }
  return { variants: matched.sort((a, b) => a.sort - b.sort) };
}

/** Whether each value of the option has its own stock; options saved before the choice do. */
export function splitsStock(option: Pick<ProductOption, 'splitsStock'>): boolean {
  return option.splitsStock !== false;
}

/**
 * The stock pool a combination draws from, as a key: its values of the options that split stock.
 * Combinations that differ only in options that don't (a grind, gift wrap) get the same key.
 */
export function stockKey(options: ProductOption[], optionValues: OptionValues): string {
  return JSON.stringify(
    options
      .filter(splitsStock)
      .map((option) => (Object.hasOwn(optionValues, option.key) ? optionValues[option.key] : null)),
  );
}

export type PoolChoice = {
  /** The existing pool the key keeps, or null for a new pool with no stock. */
  keep: string | null;
  /** Other existing pools whose stock is added to it; they are left empty. */
  merge: string[];
};

/**
 * Which pool each stock key draws from after an options change, given every combination (in
 * order) with its key and the pool its variant has now (null for a new one). A key keeps the first
 * of its variants' pools that no earlier key took and folds the others into it, adding up their
 * stock: an option stopped splitting stock. A key whose pools were all taken gets a new, empty
 * one: an option started splitting stock, and its first value keeps what there was.
 */
export function planPools(
  combos: { key: string; stockPoolId: string | null }[],
): Map<string, PoolChoice> {
  const poolsByKey = new Map<string, string[]>();
  for (const { key, stockPoolId } of combos) {
    const pools = poolsByKey.get(key) ?? [];
    if (stockPoolId !== null && !pools.includes(stockPoolId)) pools.push(stockPoolId);
    poolsByKey.set(key, pools);
  }
  const taken = new Set<string>();
  const plan = new Map<string, PoolChoice>();
  for (const [key, pools] of poolsByKey) {
    const [keep = null, ...merge] = pools.filter((pool) => !taken.has(pool));
    for (const pool of [...(keep === null ? [] : [keep]), ...merge]) taken.add(pool);
    plan.set(key, { keep, merge });
  }
  return plan;
}

/** Whether the options have this value of this option. */
export function hasOptionValue(options: ProductOption[], key: string, value: string): boolean {
  return options.some(
    (option) => option.key === key && option.values.some((item) => item.key === value),
  );
}

import { z } from 'zod';

import { localizedText } from '@/lib/localized';

import {
  MAX_OPTION_VALUES,
  MAX_OPTIONS,
  MAX_VARIANTS,
  OPTION_NAME_MAX_LENGTH,
} from './products.constants';

// A product's options (size, grind…) and their values, shared by setting them on an existing
// product and creating a product with them.

/** Names every JavaScript object already has; as keys they would be easy to mishandle. */
const RESERVED_KEYS = new Set(['constructor', 'prototype']);

const optionKey = z
  .string()
  .trim()
  .toLowerCase()
  .max(OPTION_NAME_MAX_LENGTH)
  .regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/, 'Use lowercase letters, digits, - and _, e.g. 500g')
  .refine((key) => !RESERVED_KEYS.has(key), 'This key is reserved; choose another');

function hasUniqueKeys(items: { key: string }[]): boolean {
  return new Set(items.map(({ key }) => key)).size === items.length;
}

const optionInput = z
  .object({
    key: optionKey.describe('Stays the same across languages, e.g. size'),
    name: localizedText(OPTION_NAME_MAX_LENGTH),
    values: z
      .array(z.object({ key: optionKey, label: localizedText(OPTION_NAME_MAX_LENGTH) }).strict())
      .min(1)
      .max(MAX_OPTION_VALUES)
      .refine(hasUniqueKeys, 'Each value needs its own key'),
    splitsStock: z
      .boolean()
      .default(true)
      .describe(
        'Whether each value has its own stock (a size), or every value draws from the same ' +
          'stock (a grind, gift wrap). Only physical products count stock.',
      ),
  })
  .strict();

/** Up to MAX_OPTIONS options whose values make at most MAX_VARIANTS combinations. */
export const optionsInput = z
  .array(optionInput)
  .max(MAX_OPTIONS)
  .refine(hasUniqueKeys, 'Each option needs its own key')
  .refine(
    (options) => options.reduce((count, { values }) => count * values.length, 1) <= MAX_VARIANTS,
    `At most ${MAX_VARIANTS} combinations of values`,
  );

/**
 * A new product gets `variant` without options, and `variants` (one per combination) with them.
 * For `createProductBody.superRefine`.
 */
export function variantsMatchOptions(
  body: { options: unknown[]; variant?: unknown; variants?: unknown },
  context: z.RefinementCtx,
): void {
  const issue = (path: string, message: string) =>
    context.addIssue({ code: 'custom', path: [path], message });
  if (body.options.length === 0) {
    if (!body.variant) issue('variant', 'Required for a product without options');
    if (body.variants) issue('variants', 'Only for a product with options; send variant');
  } else {
    if (!body.variants) issue('variants', 'Required with options: one per combination');
    if (body.variant) issue('variant', 'With options, send variants instead');
  }
}

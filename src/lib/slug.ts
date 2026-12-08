import { z } from 'zod';

import type { Localized } from './localized';

export const SLUG_MAX_LENGTH = 100;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A URL segment: lowercase letters and digits, words joined by single hyphens. */
export const slug = z
  .string()
  .trim()
  .toLowerCase()
  .max(SLUG_MAX_LENGTH)
  .regex(SLUG_PATTERN, 'Use lowercase letters, digits and single hyphens, e.g. kopi-arabika');

/** One slug per language; pages live at /id/<slug.id> and /en/<slug.en>. */
export const localizedSlug: z.ZodType<Localized> = z.object({ id: slug, en: slug }).strict();

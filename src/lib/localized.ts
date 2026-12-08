import { z } from 'zod';

import { registry } from '@/openapi/registry';

/** Languages the store is written in; Indonesian is the default. */
export const LOCALES = ['id', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'id';

/** Text in both languages, as admin endpoints send and receive it (API contract). */
export type Localized = { id: string; en: string };

/** Required text in both languages, trimmed. */
export function localizedText(maxLength: number): z.ZodType<Localized> {
  const text = z.string().trim().min(1).max(maxLength);
  return z.object({ id: text, en: text }).strict();
}

/** `?locale=id|en` for storefront endpoints, which return text in one language. */
export const localeQuery = z.object({ locale: z.enum(LOCALES).default(DEFAULT_LOCALE) });

/** The `Localized` response component: text in both languages. */
export const localizedResponse = registry.register(
  'Localized',
  z.object({ id: z.string(), en: z.string() }).describe('Text in Indonesian (`id`) and English'),
);

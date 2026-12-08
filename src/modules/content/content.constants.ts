/** Pages whose text and images the admin edits (LP-2); each is stored once per language. */
export const CONTENT_KEYS = ['landing'] as const;
export type ContentKey = (typeof CONTENT_KEYS)[number];

// Limits for one language. Both languages at their limits stay well under the 100 kB body limit.
export const MAX_VALUE_POINTS = 6;
/** Fetched together through the product list's `ids` filter, which takes up to 50. */
export const MAX_FEATURED_PRODUCTS = 12;
export const MAX_TESTIMONIALS = 10;
export const MAX_FAQ_ITEMS = 20;

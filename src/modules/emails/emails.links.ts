import { env } from '@/config/env';
import type { Locale } from '@/lib/localized';

/**
 * The store pages emails link to. The store must serve these paths; change them here, and only
 * here, if its routes change.
 */
export const storeLinks = {
  /** A signed-in customer's order page. */
  accountOrder: (locale: Locale, number: string): string =>
    `${env.STORE_URL}/${locale}/account/orders/${encodeURIComponent(number)}`,
  /** Where a guest looks an order up with its number and email (ACC-3). */
  orderLookup: (locale: Locale, number: string): string =>
    `${env.STORE_URL}/${locale}/orders/lookup?number=${encodeURIComponent(number)}`,
  adminOrder: (number: string): string =>
    `${env.STORE_URL}/admin/orders/${encodeURIComponent(number)}`,
  adminProduct: (id: string): string => `${env.STORE_URL}/admin/products/${encodeURIComponent(id)}`,
};

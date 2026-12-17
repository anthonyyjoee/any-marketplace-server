import { env } from '@/config/env';
import { logger } from '@/lib/logger';

/** A slow store must not keep the API busy. */
const TIMEOUT_MS = 5_000;

// Cache tags of the store's pages (API contract, "Revalidation").

/** After a product changes: its page, and the lists it may appear in. */
export function productTags(id: string): string[] {
  return ['products', `product:${id}`];
}

/** After categories change: the menus, and the product lists filtered by category. */
export const CATEGORY_TAGS = ['categories', 'products'];

export function contentTags(key: string): string[] {
  return [`content:${key}`];
}

/** After the store settings change: the contact details and social links on every page. */
export const STORE_TAGS = ['store'];

/**
 * Asks the store to refresh the pages cached under these tags. Never throws: the change is already
 * saved, so a failure is only logged. Does nothing unless the store's URL and secret are set.
 */
export async function revalidateStore(tags: string[]): Promise<void> {
  const url = env.STORE_REVALIDATE_URL;
  const secret = env.REVALIDATE_SECRET;
  if (!url || !secret) return;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ tags }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    await response.body?.cancel();
    if (!response.ok) logger.warn({ status: response.status, tags }, 'store revalidation failed');
  } catch (error) {
    logger.warn({ err: error, tags }, 'store revalidation failed');
  }
}

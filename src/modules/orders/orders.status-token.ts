import { readSignedValue, signValue } from '@/lib/encryption';

const PREFIX = 'order-status:';

/**
 * The token that lets whoever placed an order follow its status from the payment return page
 * without signing in: the order number, signed. It reveals the status and total, nothing more.
 */
export function orderStatusToken(orderNumber: string): string {
  return signValue(`${PREFIX}${orderNumber}`);
}

/** The order number a token names; null when it isn't one `orderStatusToken` made. */
export function readOrderStatusToken(token: string): string | null {
  const value = readSignedValue(token);
  if (!value?.startsWith(PREFIX)) return null;
  return value.slice(PREFIX.length) || null;
}

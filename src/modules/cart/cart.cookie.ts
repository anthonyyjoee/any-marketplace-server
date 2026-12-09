import { createHash, randomBytes } from 'node:crypto';

import type { Request, Response } from 'express';

import { env } from '@/config/env';

import { CART_COOKIE, CART_COOKIE_MAX_AGE_MS, CART_COOKIE_PATH } from './cart.constants';
import type { CartOwner } from './cart.repository';

const TOKEN_BYTES = 32;
const TOKEN_PATTERN = /^[\w-]{43}$/;

/** A new guest cart token: 256 random bits, base64url. */
export function newCartToken(): string {
  return randomBytes(TOKEN_BYTES).toString('base64url');
}

/** What the database stores in place of the token, so a leaked table can't open carts. */
export function hashCartToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** The guest cart token from the request's cookies; null when missing or malformed. */
export function readCartToken(req: Request): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const pair of header.split(';')) {
    const separator = pair.indexOf('=');
    if (separator === -1) continue;
    if (pair.slice(0, separator).trim() !== CART_COOKIE) continue;
    const value = pair.slice(separator + 1).trim();
    return TOKEN_PATTERN.test(value) ? value : null;
  }
  return null;
}

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: env.NODE_ENV === 'production',
  path: CART_COOKIE_PATH,
});

/** Sets (or renews for another 30 days) the guest cart cookie. */
export function setCartCookie(res: Response, token: string): void {
  res.cookie(CART_COOKIE, token, { ...cookieOptions(), maxAge: CART_COOKIE_MAX_AGE_MS });
}

/** Removes the guest cart cookie, once its cart is merged into an account. */
export function clearCartCookie(res: Response): void {
  res.clearCookie(CART_COOKIE, cookieOptions());
}

/** A signed-in customer's cart; otherwise the guest's by their cookie, if they have one. */
export function cartOwner(req: Request): CartOwner | null {
  if (req.user) return { userId: req.user.id };
  const token = readCartToken(req);
  return token ? { guestTokenHash: hashCartToken(token) } : null;
}

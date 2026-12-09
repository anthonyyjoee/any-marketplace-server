import type { Request } from 'express';
import { describe, expect, it } from 'vitest';

import { hashCartToken, newCartToken, readCartToken } from './cart.cookie';

const withCookie = (cookie?: string) => ({ headers: { cookie } }) as unknown as Request;

describe('cart cookie', () => {
  it('makes random tokens and stores only their hash', () => {
    const token = newCartToken();

    expect(token).toMatch(/^[\w-]{43}$/);
    expect(newCartToken()).not.toBe(token);
    expect(hashCartToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashCartToken(token)).not.toContain(token);
  });

  it('reads the token among other cookies and ignores a malformed one', () => {
    const token = newCartToken();

    expect(readCartToken(withCookie(`theme=dark; cart_token=${token}; x=1`))).toBe(token);
    expect(readCartToken(withCookie('cart_token=not-a-token'))).toBeNull();
    expect(readCartToken(withCookie('theme=dark'))).toBeNull();
    expect(readCartToken(withCookie())).toBeNull();
  });
});

import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

import { env } from '@/config/env';
import { AppError } from '@/lib/errors/app-error';

import { newCartToken } from './cart.cookie';
import { requireStoreOrigin } from './cart.origin';

const STORE = new URL(env.CORS_ORIGINS[0] ?? '').origin;
const cookie = `cart_token=${newCartToken()}`;

function check(method: string, headers: Partial<Record<string, string>>): unknown {
  const next = vi.fn();
  requireStoreOrigin({ method, headers } as unknown as Request, {} as Response, next);
  return next.mock.calls[0]?.[0];
}

describe('requireStoreOrigin', () => {
  it('lets the store change a guest cart, and anyone read it', () => {
    expect(check('POST', { cookie, origin: STORE })).toBeUndefined();
    expect(check('GET', { cookie, origin: 'https://evil.example' })).toBeUndefined();
  });

  it('lets requests without a guest cart through: there is nothing to take over', () => {
    expect(check('POST', { origin: 'https://evil.example' })).toBeUndefined();
  });

  it('refuses changes to a guest cart from another site or without an Origin', () => {
    for (const headers of [{ cookie, origin: 'https://evil.example' }, { cookie }]) {
      expect(check('DELETE', headers)).toBeInstanceOf(AppError);
      expect(check('DELETE', headers)).toMatchObject({ code: 'FORBIDDEN', status: 403 });
    }
  });
});

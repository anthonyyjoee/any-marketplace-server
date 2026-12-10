import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

import { AppError } from './errors/app-error';
import { rateLimit } from './rate-limit';

function setup(options: { max: number; windowMs: number; maxKeys?: number }) {
  let time = 1_000_000;
  const limit = rateLimit({ ...options, now: () => time });
  const call = (ip: string) => {
    const res = { setHeader: vi.fn() };
    const next = vi.fn<(error?: unknown) => void>();
    limit({ ip } as Request, res as unknown as Response, next as NextFunction);
    const error: unknown = next.mock.calls[0]?.[0];
    return { error, res };
  };
  return { call, advance: (ms: number) => (time += ms) };
}

describe('rateLimit', () => {
  it('lets max requests through per window, then refuses with Retry-After', () => {
    const { call, advance } = setup({ max: 2, windowMs: 60_000 });

    expect(call('1.1.1.1').error).toBeUndefined();
    expect(call('1.1.1.1').error).toBeUndefined();
    advance(15_000);
    const refused = call('1.1.1.1');

    expect(refused.error).toBeInstanceOf(AppError);
    expect(refused.error).toMatchObject({ code: 'RATE_LIMITED', status: 429 });
    expect(refused.res.setHeader).toHaveBeenCalledWith('Retry-After', '45');
  });

  it('counts each client on its own and starts over once the window ends', () => {
    const { call, advance } = setup({ max: 1, windowMs: 60_000 });

    call('1.1.1.1');
    expect(call('2.2.2.2').error).toBeUndefined();
    expect(call('1.1.1.1').error).toBeDefined();
    advance(60_000);
    expect(call('1.1.1.1').error).toBeUndefined();
  });

  it('tracks at most maxKeys clients', () => {
    const { call } = setup({ max: 1, windowMs: 60_000, maxKeys: 2 });

    call('1.1.1.1');
    call('2.2.2.2');
    call('3.3.3.3');

    // The oldest was forgotten to make room.
    expect(call('1.1.1.1').error).toBeUndefined();
  });
});

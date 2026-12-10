import type { NextFunction, Request, RequestHandler, Response } from 'express';

import { AppError } from './errors/app-error';

export type RateLimitOptions = {
  /** How many requests one client may make per window. */
  max: number;
  windowMs: number;
  /** Who a request counts against; the client's IP by default. */
  key?: (req: Request) => string;
  /** Most clients tracked at once; past that, expired windows are dropped, then the oldest. */
  maxKeys?: number;
  now?: () => number;
};

/**
 * Lets each client make `max` requests per fixed window, then answers 429 `RATE_LIMITED` with
 * `Retry-After` until the window ends. Counts live in this process: a restart forgets them, and
 * each instance counts on its own.
 */
export function rateLimit(options: RateLimitOptions): RequestHandler {
  const { max, windowMs, maxKeys = 10_000, now = Date.now } = options;
  const keyOf = options.key ?? ((req: Request) => req.ip ?? 'unknown');
  const windows = new Map<string, { count: number; resetAt: number }>();

  function prune(at: number): void {
    for (const [key, window] of windows) if (window.resetAt <= at) windows.delete(key);
    while (windows.size >= maxKeys) {
      const oldest = windows.keys().next().value;
      if (oldest === undefined) break;
      windows.delete(oldest);
    }
  }

  return (req: Request, res: Response, next: NextFunction) => {
    const at = now();
    const key = keyOf(req);
    let window = windows.get(key);
    if (!window || window.resetAt <= at) {
      windows.delete(key);
      if (windows.size >= maxKeys) prune(at);
      window = { count: 0, resetAt: at + windowMs };
      windows.set(key, window);
    }
    window.count += 1;
    if (window.count > max) {
      res.setHeader('Retry-After', String(Math.ceil((window.resetAt - at) / 1000)));
      next(new AppError('RATE_LIMITED', 429, 'Too many requests, try again later'));
      return;
    }
    next();
  };
}

import type { RequestHandler } from 'express';

import { env } from '@/config/env';
import { AppError } from '@/lib/errors/app-error';

import { readCartToken } from './cart.cookie';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const allowedOrigins = () => new Set(env.CORS_ORIGINS.map((url) => new URL(url).origin));

/**
 * A guest cart opens with its cookie, which a browser also sends with a form posted from another
 * site, so changes to it must come from the store's own pages: SameSite=Lax plus this Origin
 * check (PRD, security). Requests without the cookie have no cart to take over.
 */
export const requireStoreOrigin: RequestHandler = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method) || !readCartToken(req)) {
    next();
    return;
  }
  const { origin } = req.headers;
  if (origin && allowedOrigins().has(origin)) {
    next();
    return;
  }
  next(new AppError('FORBIDDEN', 403, 'Cart changes must come from the store'));
};

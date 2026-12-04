import { randomBytes } from 'node:crypto';

import { Scalar } from '@scalar/express-api-reference';
import { Router } from 'express';
import type { RequestHandler } from 'express';
import { contentSecurityPolicy } from 'helmet';

import spec from '../../openapi.json' with { type: 'json' };

/** Pinned so a new Scalar release can't change (or break) the page without a commit. */
export const SCALAR_CDN = 'https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.86.2';

const SCALAR_ASSETS = ['https://cdn.jsdelivr.net', 'https://fonts.scalar.com'];

/** Serves `openapi.json` and the interactive Scalar reference built from it at `/docs`. */
export const apiReferenceRouter = Router();

apiReferenceRouter.get('/openapi.json', (_req, res) => {
  res.json(spec);
});

apiReferenceRouter.get('/docs', (req, res, next) => {
  // The page loads Scalar from its CDN, so it gets its own policy; scripts still need the nonce.
  const nonce = randomBytes(16).toString('base64');
  const csp = contentSecurityPolicy({
    directives: {
      scriptSrc: [`'nonce-${nonce}'`, ...SCALAR_ASSETS],
      styleSrc: ["'self'", "'unsafe-inline'", ...SCALAR_ASSETS],
      fontSrc: ["'self'", 'data:', ...SCALAR_ASSETS],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'", ...SCALAR_ASSETS],
      workerSrc: ["'self'", 'blob:'],
    },
  });
  // Scalar types its handler for routes without params; this route has none either.
  const render = Scalar({
    url: '/openapi.json',
    cdn: SCALAR_CDN,
    pageTitle: 'any-marketplace API reference',
    nonce,
  }) as unknown as RequestHandler;
  csp(req, res, () => {
    void render(req, res, next);
  });
});

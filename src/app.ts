import cors from 'cors';
import express from 'express';
import type { Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';

import { apiRouter } from '@/api-router';
import { env } from '@/config/env';
import { errorHandler, notFoundHandler } from '@/lib/errors/error-handler';
import { logger } from '@/lib/logger';
import { REQUEST_ID_HEADER, resolveRequestId } from '@/lib/request-id';
import { fakePaymentsRouter } from '@/modules/fake-payments/fake-payments.routes';
import { healthRouter } from '@/modules/health/health.routes';
import { apiReferenceRouter } from '@/openapi/reference';
import { FAKE_PAYMENT_PAGE_PATH, hasFakePaymentPage } from '@/providers/payment/payment';

const JSON_BODY_LIMIT = '100kb';

/** Builds the Express app without listening, so tests can drive it directly. */
export function createApp(): Express {
  const app = express();

  // Render terminates TLS in front of the app; trust its single proxy hop for client IPs.
  app.set('trust proxy', 1);

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const id = resolveRequestId(req.headers[REQUEST_ID_HEADER]);
        res.setHeader(REQUEST_ID_HEADER, id);
        return id;
      },
    }),
  );
  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGINS,
      credentials: true,
      exposedHeaders: [REQUEST_ID_HEADER],
    }),
  );
  app.use(express.json({ limit: JSON_BODY_LIMIT }));

  app.use('/health', healthRouter);
  app.use(apiReferenceRouter);
  app.use('/api/v1', apiRouter);
  if (hasFakePaymentPage()) app.use(FAKE_PAYMENT_PAGE_PATH, fakePaymentsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

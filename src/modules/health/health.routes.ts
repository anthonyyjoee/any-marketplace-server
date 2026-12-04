import { Router } from 'express';
import type { z } from 'zod';

import { ok } from '@/lib/respond';

import type { healthResponse } from './health.schemas';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  const body: z.infer<typeof healthResponse> = { status: 'ok' };
  ok(res, body);
});

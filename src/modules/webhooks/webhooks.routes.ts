import { Router } from 'express';

import { rateLimit } from '@/lib/rate-limit';

import { xenditCallback } from './webhooks.controller';
import { WEBHOOK_LIMIT } from './webhooks.schemas';

/** `/api/v1/webhooks`: callbacks from outside services, each checked by the service it names. */
export const webhooksRouter = Router();

webhooksRouter.post('/xendit', rateLimit(WEBHOOK_LIMIT), xenditCallback);

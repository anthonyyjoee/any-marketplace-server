import { Router } from 'express';

import { xenditCallback } from './webhooks.controller';

/** `/api/v1/webhooks`: callbacks from outside services, each checked by the service it names. */
export const webhooksRouter = Router();

webhooksRouter.post('/xendit', xenditCallback);

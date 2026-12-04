import { Router } from 'express';

import { meRouter } from '@/modules/profiles/profiles.routes';

/** Every versioned endpoint, mounted at `/api/v1` by createApp. */
export const apiRouter = Router();

apiRouter.use('/me', meRouter);

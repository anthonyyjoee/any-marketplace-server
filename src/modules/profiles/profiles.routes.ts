import { Router } from 'express';

import { requireAuth } from '@/lib/auth/middleware';
import { validate } from '@/lib/validate';

import { getMe, updateMe } from './profiles.controller';
import { updateProfileBody } from './profiles.schemas';

/** `/api/v1/me`: the signed-in user's own profile. */
export const meRouter = Router();

meRouter.get('/', requireAuth, getMe);
meRouter.patch('/', requireAuth, validate({ body: updateProfileBody }), updateMe);

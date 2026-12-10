import { Router } from 'express';

import { requireAdmin } from '@/lib/auth/middleware';

import { get } from './stats.controller';

/** `/api/v1/admin/stats`: the admin overview (ADM-1). */
export const adminStatsRouter = Router();

adminStatsRouter.use(requireAdmin);
adminStatsRouter.get('/', get);

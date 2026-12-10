import { Router } from 'express';

import { requireAdmin } from '@/lib/auth/middleware';
import { validate } from '@/lib/validate';

import { list } from './audit.controller';
import { listAuditLogsQuery } from './audit.schemas';

/** `/api/v1/admin/audit-logs`: who changed what (ADM-7). */
export const adminAuditLogsRouter = Router();

adminAuditLogsRouter.use(requireAdmin);
adminAuditLogsRouter.get('/', validate({ query: listAuditLogsQuery }), list);

import type { Request, Response } from 'express';

import { paginated } from '@/lib/respond';
import type { ValidatedRequest } from '@/lib/validate';

import type { listAuditLogsQuery } from './audit.schemas';
import { listAuditLogs } from './audit.service';

type ListRequest = ValidatedRequest<{ query: typeof listAuditLogsQuery }>;

export async function list(req: Request, res: Response): Promise<void> {
  const { query } = req as unknown as ListRequest;
  const { rows, meta } = await listAuditLogs(query);
  paginated(res, rows, meta);
}

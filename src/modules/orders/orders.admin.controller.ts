import type { Request, Response } from 'express';

import { ok, paginated } from '@/lib/respond';
import type { ValidatedRequest } from '@/lib/validate';

import type { listAdminOrdersQuery, orderNumberParams } from './orders.admin.schemas';
import { getAdminOrder, listAdminOrders } from './orders.admin.service';

type ListRequest = ValidatedRequest<{ query: typeof listAdminOrdersQuery }>;
type NumberRequest = ValidatedRequest<{ params: typeof orderNumberParams }>;

export async function list(req: Request, res: Response): Promise<void> {
  const { query } = req as unknown as ListRequest;
  const { rows, meta } = await listAdminOrders(query);
  paginated(res, rows, meta);
}

export async function get(req: Request, res: Response): Promise<void> {
  const { params } = req as unknown as NumberRequest;
  ok(res, await getAdminOrder(params.number));
}

import type { Request, Response } from 'express';

import { signedInUser } from '@/lib/auth/middleware';
import { ok, paginated } from '@/lib/respond';
import type { ValidatedRequest } from '@/lib/validate';

import { changeOrderStatus } from './orders.admin.actions.service';
import type {
  changeOrderStatusBody,
  listAdminOrdersQuery,
  orderNumberParams,
} from './orders.admin.schemas';
import { getAdminOrder, listAdminOrders } from './orders.admin.service';

type ListRequest = ValidatedRequest<{ query: typeof listAdminOrdersQuery }>;
type NumberRequest = ValidatedRequest<{ params: typeof orderNumberParams }>;
type StatusRequest = ValidatedRequest<{
  params: typeof orderNumberParams;
  body: typeof changeOrderStatusBody;
}>;

export async function list(req: Request, res: Response): Promise<void> {
  const { query } = req as unknown as ListRequest;
  const { rows, meta } = await listAdminOrders(query);
  paginated(res, rows, meta);
}

export async function get(req: Request, res: Response): Promise<void> {
  const { params } = req as unknown as NumberRequest;
  ok(res, await getAdminOrder(params.number));
}

export async function changeStatus(req: Request, res: Response): Promise<void> {
  const { params, body } = req as unknown as StatusRequest;
  ok(res, await changeOrderStatus(params.number, body.status, signedInUser(req).id));
}

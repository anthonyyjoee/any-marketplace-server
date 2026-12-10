import type { Request, Response } from 'express';

import { signedInUser } from '@/lib/auth/middleware';
import { ok, paginated } from '@/lib/respond';
import type { ValidatedRequest } from '@/lib/validate';

import type {
  myOrderQuery,
  myOrdersQuery,
  orderLookupBody,
  orderLookupQuery,
  orderNumberParams,
  orderStatusParams,
} from './orders.customer.schemas';
import { getMyOrder, getOrderStatus, listMyOrders, lookupOrder } from './orders.customer.service';

type ListRequest = ValidatedRequest<{ query: typeof myOrdersQuery }>;
type LookupRequest = ValidatedRequest<{
  query: typeof orderLookupQuery;
  body: typeof orderLookupBody;
}>;
type GetRequest = ValidatedRequest<{
  params: typeof orderNumberParams;
  query: typeof myOrderQuery;
}>;

export async function listMine(req: Request, res: Response): Promise<void> {
  const { query } = req as unknown as ListRequest;
  const { rows, meta } = await listMyOrders(signedInUser(req).id, query);
  paginated(res, rows, meta);
}

export async function getMine(req: Request, res: Response): Promise<void> {
  const { params, query } = req as unknown as GetRequest;
  ok(res, await getMyOrder(signedInUser(req).id, params.number, query.locale));
}

export async function lookup(req: Request, res: Response): Promise<void> {
  const { query, body } = req as unknown as LookupRequest;
  ok(res, await lookupOrder(body, query.locale));
}

export async function status(req: Request, res: Response): Promise<void> {
  const { params } = req as unknown as ValidatedRequest<{ params: typeof orderStatusParams }>;
  ok(res, await getOrderStatus(params.token));
}

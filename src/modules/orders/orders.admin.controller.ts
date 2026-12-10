import type { Request, Response } from 'express';
import type { z } from 'zod';

import { signedInUser } from '@/lib/auth/middleware';
import { fromApiAmount } from '@/lib/money';
import { ok, paginated } from '@/lib/respond';
import type { ValidatedRequest } from '@/lib/validate';

import type {
  changeOrdersStatusBody,
  changeOrderStatusBody,
  orderItemParams,
  orderNotesBody,
  shipOrderBody,
} from './orders.admin.actions.schemas';
import {
  cancelOrder,
  changeOrdersStatus,
  changeOrderStatus,
  resetItemDownloads,
  saveOrderNotes,
  shipOrder,
} from './orders.admin.actions.service';
import type { listAdminOrdersQuery, orderNumberParams } from './orders.admin.schemas';
import { getAdminOrder, getPackingSlip, listAdminOrders } from './orders.admin.service';
import type { refundOrderBody } from './orders.refunds.schemas';
import { refundOrder } from './orders.refunds.service';

type ListRequest = ValidatedRequest<{ query: typeof listAdminOrdersQuery }>;
type NumberRequest = ValidatedRequest<{ params: typeof orderNumberParams }>;
type ItemRequest = ValidatedRequest<{ params: typeof orderItemParams }>;
type BodyRequest<Body extends z.ZodType> = ValidatedRequest<{
  params: typeof orderNumberParams;
  body: Body;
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
  const { params, body } = req as unknown as BodyRequest<typeof changeOrderStatusBody>;
  ok(res, await changeOrderStatus(params.number, body.status, signedInUser(req).id));
}

export async function ship(req: Request, res: Response): Promise<void> {
  const { params, body } = req as unknown as BodyRequest<typeof shipOrderBody>;
  ok(res, await shipOrder(params.number, body, signedInUser(req).id));
}

export async function saveNotes(req: Request, res: Response): Promise<void> {
  const { params, body } = req as unknown as BodyRequest<typeof orderNotesBody>;
  ok(res, await saveOrderNotes(params.number, body.notes));
}

export async function cancel(req: Request, res: Response): Promise<void> {
  const { params } = req as unknown as NumberRequest;
  ok(res, await cancelOrder(params.number, signedInUser(req).id));
}

export async function packingSlip(req: Request, res: Response): Promise<void> {
  const { params } = req as unknown as NumberRequest;
  ok(res, await getPackingSlip(params.number));
}

export async function refund(req: Request, res: Response): Promise<void> {
  const { params, body } = req as unknown as BodyRequest<typeof refundOrderBody>;
  const input = { ...body, amount: fromApiAmount(body.amount) };
  ok(res, await refundOrder(params.number, input, signedInUser(req).id));
}

export async function resetDownloads(req: Request, res: Response): Promise<void> {
  const { params } = req as unknown as ItemRequest;
  ok(res, await resetItemDownloads(params.number, params.itemId, signedInUser(req).id));
}

type BulkStatusRequest = ValidatedRequest<{ body: typeof changeOrdersStatusBody }>;

export async function changeManyStatuses(req: Request, res: Response): Promise<void> {
  const { body } = req as unknown as BulkStatusRequest;
  const results = await changeOrdersStatus(body.numbers, body.status, signedInUser(req).id);
  ok(res, { results });
}

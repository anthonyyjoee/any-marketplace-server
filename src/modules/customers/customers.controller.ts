import type { Request, Response } from 'express';

import { ok, paginated } from '@/lib/respond';
import type { ValidatedRequest } from '@/lib/validate';

import type { customerParams, listCustomersQuery } from './customers.schemas';
import { getCustomer, listCustomers } from './customers.service';

type ListRequest = ValidatedRequest<{ query: typeof listCustomersQuery }>;
type IdRequest = ValidatedRequest<{ params: typeof customerParams }>;

export async function list(req: Request, res: Response): Promise<void> {
  const { query } = req as unknown as ListRequest;
  const { rows, meta } = await listCustomers(query);
  paginated(res, rows, meta);
}

export async function get(req: Request, res: Response): Promise<void> {
  const { params } = req as unknown as IdRequest;
  ok(res, await getCustomer(params.id));
}

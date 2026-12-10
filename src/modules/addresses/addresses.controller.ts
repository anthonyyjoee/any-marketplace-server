import type { Request, Response } from 'express';

import { signedInUser } from '@/lib/auth/middleware';
import { noContent, ok } from '@/lib/respond';
import type { ValidatedRequest } from '@/lib/validate';

import type { addressParams, createAddressBody, updateAddressBody } from './addresses.schemas';
import { createAddress, deleteAddress, listAddresses, updateAddress } from './addresses.service';

type CreateRequest = ValidatedRequest<{ body: typeof createAddressBody }>;
type UpdateRequest = ValidatedRequest<{
  params: typeof addressParams;
  body: typeof updateAddressBody;
}>;
type DeleteRequest = ValidatedRequest<{ params: typeof addressParams }>;

export async function list(req: Request, res: Response): Promise<void> {
  ok(res, await listAddresses(signedInUser(req).id));
}

export async function create(req: Request, res: Response): Promise<void> {
  const { body } = req as unknown as CreateRequest;
  ok(res, await createAddress(signedInUser(req).id, body), 201);
}

export async function update(req: Request, res: Response): Promise<void> {
  const { params, body } = req as unknown as UpdateRequest;
  ok(res, await updateAddress(signedInUser(req).id, params.id, body));
}

export async function remove(req: Request, res: Response): Promise<void> {
  const { params } = req as unknown as DeleteRequest;
  await deleteAddress(signedInUser(req).id, params.id);
  noContent(res);
}

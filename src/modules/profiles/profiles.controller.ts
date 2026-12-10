import type { Request, Response } from 'express';

import { signedInUser } from '@/lib/auth/middleware';
import { noContent, ok } from '@/lib/respond';
import type { ValidatedRequest } from '@/lib/validate';

import { toProfileResponse } from './profiles.mapper';
import type { updateProfileBody } from './profiles.schemas';
import { deleteAccount, exportAccount, getProfile, updateProfile } from './profiles.service';

type UpdateMeRequest = ValidatedRequest<{ body: typeof updateProfileBody }>;

export async function getMe(req: Request, res: Response): Promise<void> {
  const user = signedInUser(req);
  const profile = await getProfile(user.id);
  ok(res, toProfileResponse(profile, user.email));
}

export async function updateMe(req: Request, res: Response): Promise<void> {
  const user = signedInUser(req);
  const { body } = req as unknown as UpdateMeRequest;
  const profile = await updateProfile(user.id, body);
  ok(res, toProfileResponse(profile, user.email));
}

const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;

export async function exportMe(req: Request, res: Response): Promise<void> {
  const user = signedInUser(req);
  const data = await exportAccount(user);
  // Named by the Jakarta date, as the store keeps time.
  const day = new Date(Date.parse(data.exportedAt) + JAKARTA_OFFSET_MS).toISOString().slice(0, 10);
  res.set({
    'content-disposition': `attachment; filename="account-data-${day}.json"`,
    'cache-control': 'private, no-store',
  });
  ok(res, data);
}

export async function deleteMe(req: Request, res: Response): Promise<void> {
  await deleteAccount(signedInUser(req).id);
  noContent(res);
}

import type { Request, Response } from 'express';

import { signedInUser } from '@/lib/auth/middleware';
import { ok } from '@/lib/respond';
import type { ValidatedRequest } from '@/lib/validate';

import { toProfileResponse } from './profiles.mapper';
import type { updateProfileBody } from './profiles.schemas';
import { getProfile, updateProfile } from './profiles.service';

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

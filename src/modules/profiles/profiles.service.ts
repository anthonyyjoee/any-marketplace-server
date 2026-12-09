import type { Profile } from '@/generated/prisma/client';
import { AppError } from '@/lib/errors/app-error';
import type { Locale } from '@/lib/localized';

import { findAdminContacts, findProfileById, updateProfileById } from './profiles.repository';
import type { UpdateProfileInput } from './profiles.schemas';

/** The profile the sign-up trigger created; NOT_FOUND only if the account is being deleted. */
export async function getProfile(userId: string): Promise<Profile> {
  const profile = await findProfileById(userId);
  if (!profile) throw new AppError('NOT_FOUND', 404, 'Profile not found');
  return profile;
}

/** Changes only name, phone and locale; the role is never set here. */
export async function updateProfile(userId: string, input: UpdateProfileInput): Promise<Profile> {
  await getProfile(userId);
  return updateProfileById(userId, input);
}

/** Where admin notifications go (NTF-2): every admin's email, with their language. */
export function getAdminContacts(): Promise<{ email: string; locale: Locale }[]> {
  return findAdminContacts();
}

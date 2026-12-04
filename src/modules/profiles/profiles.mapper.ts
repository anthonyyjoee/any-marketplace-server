import type { Profile } from '@/generated/prisma/client';

import type { ProfileResponse } from './profiles.schemas';

/** The API shape of a profile; the email comes from the access token (Supabase Auth owns it). */
export function toProfileResponse(profile: Profile, email: string | null): ProfileResponse {
  return {
    id: profile.id,
    email,
    name: profile.name,
    phone: profile.phone,
    role: profile.role,
    locale: profile.locale,
    createdAt: profile.createdAt.toISOString(),
  };
}

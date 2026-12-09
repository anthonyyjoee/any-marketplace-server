import type { Prisma, Profile } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import type { Locale } from '@/lib/localized';

export function findProfileById(id: string): Promise<Profile | null> {
  return prisma.profile.findUnique({ where: { id } });
}

export function updateProfileById(id: string, data: Prisma.ProfileUpdateInput): Promise<Profile> {
  return prisma.profile.update({ where: { id }, data });
}

/** The sign-in email and language of every admin. */
export async function findAdminContacts(): Promise<{ email: string; locale: Locale }[]> {
  return prisma.$queryRaw<{ email: string; locale: Locale }[]>`
    SELECT u.email, p.locale::text AS locale
    FROM profiles p JOIN auth.users u ON u.id = p.id
    WHERE p.role = 'admin' AND u.email IS NOT NULL
    ORDER BY u.email`;
}

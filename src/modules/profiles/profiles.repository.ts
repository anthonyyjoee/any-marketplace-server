import type { Prisma, Profile } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import type { Transaction } from '@/lib/db';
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

/** When the user accepted the privacy policy at sign-up, as the client recorded it; null if never. */
export async function findConsentedAt(id: string): Promise<string | null> {
  const rows = await prisma.$queryRaw<{ consented_at: string | null }[]>`
    SELECT raw_user_meta_data ->> 'consentedAt' AS consented_at FROM auth.users WHERE id = ${id}::uuid`;
  return rows[0]?.consented_at ?? null;
}

/** Locks the profile row until the transaction ends, so no order is placed while it is deleted. */
export async function lockProfile(tx: Transaction, id: string): Promise<{ role: string } | null> {
  const rows = await tx.$queryRaw<{ role: string }[]>`
    SELECT role::text AS role FROM profiles WHERE id = ${id}::uuid FOR UPDATE`;
  return rows[0] ?? null;
}

/**
 * Deletes the sign-in account. Its sessions go with it, and the trigger on auth.users removes the
 * profile, whose addresses and cart cascade; orders keep their rows with the user link cleared.
 */
export async function deleteAuthUser(tx: Transaction, id: string): Promise<void> {
  await tx.$executeRaw`DELETE FROM auth.users WHERE id = ${id}::uuid`;
}

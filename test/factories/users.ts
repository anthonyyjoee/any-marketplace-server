import { randomUUID } from 'node:crypto';

import { prisma } from '@/lib/db';

/**
 * Inserts a Supabase Auth user straight into auth.users (the sign-up trigger then creates its
 * profile) and returns the id. Pass the metadata the client would send at sign-up.
 */
export async function createAuthUser(metadata: Record<string, string> = {}): Promise<string> {
  const id = randomUUID();
  await prisma.$executeRaw`
    INSERT INTO auth.users (id, email, raw_user_meta_data)
    VALUES (${id}::uuid, ${`${id}@users.test`}, ${JSON.stringify(metadata)}::jsonb)`;
  return id;
}

/** Deletes the auth user; the delete trigger removes the profile and what cascades from it. */
export async function deleteAuthUser(id: string): Promise<void> {
  await prisma.$executeRaw`DELETE FROM auth.users WHERE id = ${id}::uuid`;
}

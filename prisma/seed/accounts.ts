import { createClient } from '@supabase/supabase-js';

import type { PrismaClient, Role } from '@/generated/prisma/client';

type SupabaseConfig = { url: string; secretKey: string };

export type AccountSpec = {
  email: string;
  password: string;
  role: Role;
  name: string;
  locale: 'id' | 'en';
};

export type AccountResult = { id: string; created: boolean };

/**
 * Makes sure a confirmed Supabase Auth user exists with the given role. An existing user keeps
 * their password and name; only the role is set. Safe to run again.
 */
export async function ensureAccount(
  prisma: PrismaClient,
  supabase: SupabaseConfig,
  account: AccountSpec,
): Promise<AccountResult> {
  const email = account.email.toLowerCase();
  const [existing] = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id::text FROM auth.users WHERE lower(email) = ${email} LIMIT 1`;

  let id = existing?.id;
  if (!id) {
    const admin = createClient(supabase.url, supabase.secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: account.password,
      email_confirm: true,
      user_metadata: { name: account.name, locale: account.locale },
    });
    if (error) throw error;
    id = data.user.id;
  }

  // The sign-up trigger made the profile; upsert in case the user predates the trigger.
  await prisma.profile.upsert({
    where: { id },
    create: { id, name: account.name, locale: account.locale, role: account.role },
    update: { role: account.role },
  });
  return { id, created: !existing };
}

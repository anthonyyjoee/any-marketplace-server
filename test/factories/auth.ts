import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';

/** Every factory account uses this domain. */
export const TEST_AUTH_DOMAIN = '@auth.test';

const PASSWORD = 'test-password-123';

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set; run integration tests with npm run test:int`);
  return value;
}

const options = { auth: { persistSession: false, autoRefreshToken: false } };

/** The local stack's admin client (secret key from `supabase status`, never committed). */
function adminClient() {
  return createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SECRET_KEY'), options);
}

export type SignedInUser = { id: string; email: string; accessToken: string };

/** Signs up a confirmed user through local Supabase Auth and signs them in. */
export async function createSignedInUser(
  metadata: Record<string, string> = {},
): Promise<SignedInUser> {
  const email = `user-${randomUUID().slice(0, 8)}${TEST_AUTH_DOMAIN}`;
  const created = await adminClient().auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: metadata,
  });
  if (created.error) throw created.error;

  const client = createClient(
    requireEnv('SUPABASE_URL'),
    requireEnv('SUPABASE_PUBLISHABLE_KEY'),
    options,
  );
  const session = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (session.error) throw session.error;

  return { id: created.data.user.id, email, accessToken: session.data.session.access_token };
}

/** Deletes a user made by createSignedInUser (their profile goes with them). */
export async function deleteUser(id: string): Promise<void> {
  const { error } = await adminClient().auth.admin.deleteUser(id);
  if (error) throw error;
}

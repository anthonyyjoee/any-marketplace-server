import { createClient, isAuthRetryableFetchError } from '@supabase/supabase-js';

import { env } from '@/config/env';

/** The signed-in user behind a request; `id` equals `profiles.id`. */
export type AuthUser = { id: string; email: string | null };

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

/**
 * Verifies a Supabase access token. With asymmetric signing keys the signature is checked locally
 * against the project's JWKS, which supabase-js fetches once and caches. Returns null for an
 * invalid or expired token; throws when Supabase can't be reached.
 */
export async function verifyAccessToken(token: string): Promise<AuthUser | null> {
  const { data, error } = await supabase.auth.getClaims(token);
  if (error) {
    if (isAuthRetryableFetchError(error)) throw error;
    return null;
  }
  if (!data) return null;
  const { sub, email } = data.claims;
  return { id: sub, email: typeof email === 'string' ? email : null };
}

const BEARER = /^Bearer ([^\s]+)$/i;

/** The token from an `Authorization: Bearer <token>` header, or null. */
export function readBearerToken(header: string | undefined): string | null {
  return BEARER.exec(header ?? '')?.[1] ?? null;
}

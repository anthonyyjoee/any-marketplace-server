import { z } from 'zod';

const commaSeparatedUrls = z
  .string()
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.url()).min(1));

/** An optional variable; an empty value counts as not set. */
function optional<T extends z.ZodType>(schema: T) {
  return z.preprocess((value) => (value === '' ? undefined : value), schema.optional());
}

/** The keys each real outside-service provider needs. */
const providerKeys = [
  ['PAYMENT_PROVIDER', 'xendit', ['XENDIT_SECRET_KEY', 'XENDIT_CALLBACK_TOKEN']],
  ['SHIPPING_PROVIDER', 'rajaongkir', ['RAJAONGKIR_API_KEY']],
  ['EMAIL_PROVIDER', 'resend', ['RESEND_API_KEY', 'EMAIL_FROM']],
] as const;

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    CORS_ORIGINS: commaSeparatedUrls,
    /** Postgres through Supabase's session pooler (port 5432), as the table-owning `postgres` role. */
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    /** The Supabase project URL (local: http://127.0.0.1:54321). */
    SUPABASE_URL: z.url(),
    /** Publishable (public) key; enough to verify access tokens. */
    SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
    /**
     * S3-compatible file storage: Cloudflare R2 when deployed
     * (https://<account id>.r2.cloudflarestorage.com), the local Supabase Storage in development.
     */
    STORAGE_ENDPOINT: z.url(),
    /** R2 ignores the region (`auto`); the local Supabase Storage expects `local`. */
    STORAGE_REGION: z.string().min(1).default('auto'),
    STORAGE_ACCESS_KEY_ID: z.string().min(1),
    STORAGE_SECRET_ACCESS_KEY: z.string().min(1),
    /** Product images, served to anyone through STORAGE_PUBLIC_URL. */
    STORAGE_PUBLIC_BUCKET: z.string().min(1).default('images'),
    /** Digital products, only downloaded through short-lived signed URLs. */
    STORAGE_PRIVATE_BUCKET: z.string().min(1).default('digital-files'),
    /** Where the public bucket is served, without a trailing slash: https://images.<domain>. */
    STORAGE_PUBLIC_URL: z.url().transform((url) => url.replace(/\/+$/, '')),
    /** Encrypts license keys in the database: 32 random bytes, base64 (`openssl rand -base64 32`). */
    ENCRYPTION_KEY: z
      .string()
      .refine(
        (value) => Buffer.from(value, 'base64').length === 32,
        'Must be 32 bytes, base64-encoded',
      ),
    /**
     * The store's revalidation route (https://<domain>/api/revalidate) and the secret it checks.
     * Without them the store isn't told about catalog changes (fine locally and in tests).
     */
    STORE_REVALIDATE_URL: optional(z.url({ protocol: /^https?$/ })),
    REVALIDATE_SECRET: optional(z.string().min(32)),
    /**
     * Outside services. `fake` (the default) answers in-process, for development and tests; a real
     * provider needs its keys, checked below.
     */
    PAYMENT_PROVIDER: z.enum(['xendit', 'fake']).default('fake'),
    /** Xendit secret API key: xnd_development_… in test mode, xnd_production_… live. */
    XENDIT_SECRET_KEY: optional(z.string().startsWith('xnd_')),
    /** Xendit's webhook verification token, sent with every callback as `x-callback-token`. */
    XENDIT_CALLBACK_TOKEN: optional(z.string().min(1)),
    SHIPPING_PROVIDER: z.enum(['rajaongkir', 'fake']).default('fake'),
    /** RajaOngkir shipping cost API key. */
    RAJAONGKIR_API_KEY: optional(z.string().min(1)),
    EMAIL_PROVIDER: z.enum(['resend', 'fake']).default('fake'),
    /** Resend API key (re_…). */
    RESEND_API_KEY: optional(z.string().startsWith('re_')),
    /** Who emails come from, on a domain verified in Resend: `Store <orders@domain>`. */
    EMAIL_FROM: optional(z.string().regex(/^[^<>]*<[^\s@<>]+@[^\s@<>]+>$|^[^\s@<>]+@[^\s@<>]+$/)),
    /**
     * The API's public address, for download links in emails. Render sets RENDER_EXTERNAL_URL;
     * locally it is http://localhost:<PORT>.
     */
    API_URL: optional(z.url({ protocol: /^https?$/ }).transform((url) => url.replace(/\/+$/, ''))),
    RENDER_EXTERNAL_URL: optional(z.url()),
    /**
     * `true` only on the live demo: every night its orders, carts and audit trail are deleted
     * and its catalog, landing page and demo logins restored. Never on a real store.
     */
    DEMO_RESET: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.stringbool().default(false),
    ),
    /**
     * `true` makes admin routes ask for a two-factor (aal2) session: an admin who signed in with
     * a password alone gets 403 MFA_REQUIRED until they enter a code from their authenticator.
     */
    ADMIN_REQUIRE_MFA: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.stringbool().default(false),
    ),
    /** Sentry project DSN; empty sends no error reports. */
    SENTRY_DSN: optional(z.url({ protocol: /^https$/ })),
    /** Which deployment reports come from, e.g. `staging`; defaults to NODE_ENV. */
    SENTRY_ENVIRONMENT: optional(z.string().min(1).max(64)),
    /** Set by Render: the deployed commit, reported as the release. */
    RENDER_GIT_COMMIT: optional(z.string().min(1)),
    /** The store's address, for links in emails; defaults to the first of CORS_ORIGINS. */
    STORE_URL: optional(
      z.url({ protocol: /^https?$/ }).transform((url) => url.replace(/\/+$/, '')),
    ),
  })
  .refine((env) => !env.STORE_REVALIDATE_URL === !env.REVALIDATE_SECRET, {
    message: 'Set both STORE_REVALIDATE_URL and REVALIDATE_SECRET, or neither',
    path: ['REVALIDATE_SECRET'],
  })
  .superRefine((env, ctx) => {
    for (const [selector, provider, keys] of providerKeys) {
      if (env[selector] !== provider) continue;
      for (const key of keys.filter((name) => !env[name])) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: `Required when ${selector}=${provider}`,
        });
      }
    }
  })
  // CORS_ORIGINS has at least one origin.
  .transform(({ RENDER_EXTERNAL_URL, ...env }) => ({
    ...env,
    STORE_URL: env.STORE_URL ?? (env.CORS_ORIGINS[0] as string),
    API_URL:
      env.API_URL ?? RENDER_EXTERNAL_URL?.replace(/\/+$/, '') ?? `http://localhost:${env.PORT}`,
  }));

export type Env = z.infer<typeof envSchema>;

/** Parses environment variables; throws one error listing every missing or invalid variable. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment variables:\n${problems}`);
  }
  return result.data;
}

export const env = parseEnv(process.env);

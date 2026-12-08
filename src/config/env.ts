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
  })
  .refine((env) => !env.STORE_REVALIDATE_URL === !env.REVALIDATE_SECRET, {
    message: 'Set both STORE_REVALIDATE_URL and REVALIDATE_SECRET, or neither',
    path: ['REVALIDATE_SECRET'],
  });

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

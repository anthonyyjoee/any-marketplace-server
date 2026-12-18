import { z } from 'zod';

/** An optional variable; an empty value (as .env.example leaves it) counts as not set. */
function optional<T extends z.ZodType>(schema: T) {
  return z.preprocess((value) => (value === '' ? undefined : value), schema.optional());
}

/**
 * Variables only the seed scripts read. The secret key can create and delete users, so the
 * running API never loads it.
 */
const seedEnvSchema = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_SECRET_KEY: optional(z.string().min(1)),
  ADMIN_EMAIL: optional(z.email()),
  ADMIN_PASSWORD: optional(z.string().min(8)),
  /** Password for the demo customer and demo admin; without it seed:demo makes no accounts. */
  DEMO_PASSWORD: optional(z.string().min(8)),
});

export type SeedEnv = z.infer<typeof seedEnvSchema>;

export function parseSeedEnv(source: Record<string, string | undefined>): SeedEnv {
  const result = seedEnvSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid seed variables:\n${problems}`);
  }
  return result.data;
}

/** What creating accounts needs; throws a clear error when the secret key is missing. */
export function supabaseAdminConfig(seedEnv: SeedEnv): { url: string; secretKey: string } {
  if (!seedEnv.SUPABASE_SECRET_KEY) {
    throw new Error('Set SUPABASE_SECRET_KEY (see .env.example) to create accounts.');
  }
  return { url: seedEnv.SUPABASE_URL, secretKey: seedEnv.SUPABASE_SECRET_KEY };
}

export function readSeedEnv(): SeedEnv {
  return parseSeedEnv(process.env);
}

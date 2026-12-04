import { z } from 'zod';

/**
 * Variables only the seed scripts read. The secret key can create and delete users, so the
 * running API never loads it.
 */
const seedEnvSchema = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_SECRET_KEY: z.string().min(1).optional(),
  ADMIN_EMAIL: z.email().optional(),
  ADMIN_PASSWORD: z.string().min(8).optional(),
  /** Password for the demo customer and demo admin; without it seed:demo makes no accounts. */
  DEMO_PASSWORD: z.string().min(8).optional(),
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

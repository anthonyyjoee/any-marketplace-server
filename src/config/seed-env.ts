import { z } from 'zod';

/**
 * Variables only the seed scripts read. The secret key can create and delete users, so the
 * running API never loads it.
 */
const seedEnvSchema = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_SECRET_KEY: z.string().min(1),
  ADMIN_EMAIL: z.email().optional(),
  ADMIN_PASSWORD: z.string().min(8).optional(),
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

export function readSeedEnv(): SeedEnv {
  return parseSeedEnv(process.env);
}

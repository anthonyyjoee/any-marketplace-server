import { randomUUID } from 'node:crypto';

import { afterAll, describe, expect, it } from 'vitest';

import { prisma } from './db';

afterAll(async () => {
  await prisma.$disconnect();
});

async function createAuthUser(metadata: Record<string, string>): Promise<string> {
  const id = randomUUID();
  await prisma.$executeRaw`
    INSERT INTO auth.users (id, email, raw_user_meta_data)
    VALUES (${id}::uuid, ${`${id}@example.com`}, ${JSON.stringify(metadata)}::jsonb)`;
  return id;
}

async function deleteAuthUser(id: string): Promise<void> {
  await prisma.$executeRaw`DELETE FROM auth.users WHERE id = ${id}::uuid`;
}

describe('prisma', () => {
  it('connects to the local database as the table owner', async () => {
    const [row] = await prisma.$queryRaw<{ user: string }[]>`SELECT current_user AS "user"`;

    expect(row?.user).toBe('postgres');
  });
});

describe('profiles', () => {
  it('creates a customer profile from the sign-up metadata', async () => {
    const id = await createAuthUser({ name: ' Siti ', locale: 'en' });

    const profile = await prisma.profile.findUnique({ where: { id } });

    expect(profile).toMatchObject({ name: 'Siti', locale: 'en', role: 'customer', phone: null });
    await deleteAuthUser(id);
  });

  it('defaults to Indonesian when the locale is missing or unknown', async () => {
    const id = await createAuthUser({ locale: 'fr' });

    const profile = await prisma.profile.findUnique({ where: { id } });

    expect(profile).toMatchObject({ name: null, locale: 'id' });
    await deleteAuthUser(id);
  });

  it('removes the profile when the auth user is deleted', async () => {
    const id = await createAuthUser({});

    await deleteAuthUser(id);

    expect(await prisma.profile.findUnique({ where: { id } })).toBeNull();
  });
});

describe('row-level security', () => {
  // Blocks Supabase's Data API; the API connects as the tables' owner, which RLS doesn't restrict.
  it('is enabled with no policies on every table', async () => {
    const tables = await prisma.$queryRaw<{ table: string; rls: boolean; policies: bigint }[]>`
      SELECT c.relname AS "table", c.relrowsecurity AS rls,
             (SELECT count(*) FROM pg_policies p
               WHERE p.schemaname = 'public' AND p.tablename = c.relname) AS policies
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> '_prisma_migrations'`;

    expect(tables.length).toBeGreaterThan(0);
    expect(tables.filter((table) => !table.rls || table.policies > 0n)).toEqual([]);
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/db';
import { deleteUser } from '@test/factories/auth';

import { DEMO_ADMIN_EMAIL, DEMO_CUSTOMER_EMAIL, seedDemoAccounts } from './demo-accounts';

const supabase = {
  url: process.env.SUPABASE_URL ?? '',
  secretKey: process.env.SUPABASE_SECRET_KEY ?? '',
};
const emails = [DEMO_CUSTOMER_EMAIL, DEMO_ADMIN_EMAIL];
let existedBefore: string[] = [];

async function accounts() {
  return prisma.$queryRaw<{ id: string; email: string }[]>`
    SELECT id::text, email FROM auth.users WHERE email = ANY(${emails})`;
}

beforeAll(async () => {
  // Keep demo accounts a developer already made; remove only what this test creates.
  existedBefore = (await accounts()).map((account) => account.email);
});

afterAll(async () => {
  for (const account of await accounts()) {
    if (!existedBefore.includes(account.email)) await deleteUser(account.id);
  }
  await prisma.$disconnect();
});

describe('seedDemoAccounts', () => {
  it('creates a demo customer with one address and a demo admin, also when run twice', async () => {
    await seedDemoAccounts(prisma, supabase, 'demo-password-1');
    await seedDemoAccounts(prisma, supabase, 'demo-password-1');

    const rows = await accounts();
    const roles = await prisma.profile.findMany({
      where: { id: { in: rows.map((row) => row.id) } },
      select: { id: true, role: true, addresses: true },
    });
    const byEmail = new Map(rows.map((row) => [row.email, roles.find((r) => r.id === row.id)]));
    expect(byEmail.get(DEMO_CUSTOMER_EMAIL)).toMatchObject({ role: 'customer' });
    expect(byEmail.get(DEMO_CUSTOMER_EMAIL)?.addresses).toHaveLength(1);
    expect(byEmail.get(DEMO_ADMIN_EMAIL)).toMatchObject({ role: 'admin' });
  });
});

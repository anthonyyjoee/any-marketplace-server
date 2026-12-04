import { randomUUID } from 'node:crypto';

import { afterAll, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/db';
import { deleteUser } from '@test/factories/auth';

import { ensureAccount } from './accounts';

const supabase = {
  url: process.env.SUPABASE_URL ?? '',
  secretKey: process.env.SUPABASE_SECRET_KEY ?? '',
};
const created: string[] = [];

afterAll(async () => {
  for (const id of created) await deleteUser(id);
  await prisma.$disconnect();
});

function spec(email: string) {
  return {
    email,
    password: 'admin-password-1',
    role: 'admin' as const,
    name: 'Admin',
    locale: 'id' as const,
  };
}

describe('ensureAccount', () => {
  it('creates a confirmed admin, then finds the same user on a second run', async () => {
    const email = `admin-${randomUUID().slice(0, 8)}@auth.test`;

    const first = await ensureAccount(prisma, supabase, spec(email));
    created.push(first.id);
    const second = await ensureAccount(prisma, supabase, spec(email.toUpperCase()));

    expect(first.created).toBe(true);
    expect(second).toEqual({ id: first.id, created: false });
    const profile = await prisma.profile.findUnique({ where: { id: first.id } });
    expect(profile?.role).toBe('admin');
  });

  it('promotes an existing customer without touching their name', async () => {
    const email = `customer-${randomUUID().slice(0, 8)}@auth.test`;
    const customer = await ensureAccount(prisma, supabase, {
      ...spec(email),
      role: 'customer',
      name: 'Budi',
    });
    created.push(customer.id);

    await ensureAccount(prisma, supabase, { ...spec(email), name: 'Someone else' });

    const profile = await prisma.profile.findUnique({ where: { id: customer.id } });
    expect(profile).toMatchObject({ role: 'admin', name: 'Budi' });
  });
});

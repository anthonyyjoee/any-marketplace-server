import type { PrismaClient } from '@/generated/prisma/client';

import { ensureAccount } from './accounts';

export const DEMO_CUSTOMER_EMAIL = 'customer@demo.test';
export const DEMO_ADMIN_EMAIL = 'admin@demo.test';

const DEMO_ADDRESS = {
  recipient: 'Siti Rahma',
  phone: '+6281234567890',
  province: 'DKI Jakarta',
  city: 'Jakarta Selatan',
  district: 'Kebayoran Baru',
  subdistrict: 'Selong',
  postalCode: '12110',
  line: 'Jl. Senopati No. 10, RT 02/RW 03',
  rajaongkirDestinationId: 17544,
  isDefault: true,
};

/** The live demo's two logins: a customer with a saved address, and an admin. */
export async function seedDemoAccounts(
  prisma: PrismaClient,
  supabase: { url: string; secretKey: string },
  password: string,
): Promise<void> {
  const customer = await ensureAccount(prisma, supabase, {
    email: DEMO_CUSTOMER_EMAIL,
    password,
    role: 'customer',
    name: 'Siti Rahma',
    locale: 'id',
  });
  await ensureAccount(prisma, supabase, {
    email: DEMO_ADMIN_EMAIL,
    password,
    role: 'admin',
    name: 'Demo Admin',
    locale: 'en',
  });

  const hasAddress = await prisma.address.count({ where: { userId: customer.id } });
  if (hasAddress === 0) {
    await prisma.address.create({ data: { userId: customer.id, ...DEMO_ADDRESS } });
  }
}

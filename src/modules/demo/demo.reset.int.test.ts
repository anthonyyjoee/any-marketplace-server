import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { Env } from '@/config/env';
import { prisma } from '@/lib/db';
import { DEMO_CUSTOMER_EMAIL } from '@seed/demo-accounts';
import { demoProducts } from '@seed/demo-data';
import { createCategory, createPhysicalProduct } from '@test/factories/catalog';
import { createOrder } from '@test/factories/orders';

import { resetDemoData } from './demo.service';

vi.mock('@/config/env', async (importOriginal) => {
  const actual = await importOriginal<{ env: Env }>();
  return { env: { ...actual.env, DEMO_RESET: true } };
});

const demoProduct = demoProducts[0]!;
const demoVariant = demoProduct.variants[0]!;
let customerId: string;
let createdCustomer = false;

beforeAll(async () => {
  const [existing] = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id::text FROM auth.users WHERE lower(email) = ${DEMO_CUSTOMER_EMAIL}`;
  customerId = existing?.id ?? randomUUID();
  if (!existing) {
    createdCustomer = true;
    await prisma.$executeRaw`
      INSERT INTO auth.users (id, email, raw_user_meta_data)
      VALUES (${customerId}::uuid, ${DEMO_CUSTOMER_EMAIL}, '{}'::jsonb)`;
  }
});

afterAll(async () => {
  if (createdCustomer)
    await prisma.$executeRaw`DELETE FROM auth.users WHERE id = ${customerId}::uuid`;
  await prisma.$disconnect();
});

// It deletes every order in the database: only CI's database, made for one run, may lose them.
describe.runIf(process.env.CI)('resetDemoData', () => {
  it('puts the demo back as the seed made it, and can run again', async () => {
    await resetDemoData();
    // What visitors do to the demo during the day.
    const extra = await createPhysicalProduct({ categoryId: (await createCategory()).id });
    const variant = await prisma.productVariant.findUniqueOrThrow({
      where: { sku: demoVariant.sku },
      select: { id: true, productId: true, stockPoolId: true },
    });
    await prisma.productVariant.update({ where: { id: variant.id }, data: { price: 1n } });
    await prisma.stockPool.update({ where: { id: variant.stockPoolId }, data: { stock: 0 } });
    await createOrder([{ ...variant, variantId: variant.id, price: 1n }]);
    await prisma.profile.update({ where: { id: customerId }, data: { role: 'admin', name: 'X' } });
    await prisma.address.deleteMany({ where: { userId: customerId } });
    await prisma.pageContent.updateMany({ where: { key: 'landing' }, data: { value: {} } });

    const result = await resetDemoData();

    expect(result).toMatchObject({ products: 1, categories: 1 });
    expect(await prisma.order.count()).toBe(0);
    expect(await prisma.auditLog.count()).toBe(0);
    expect(await prisma.product.findUnique({ where: { id: extra.id } })).toBeNull();
    const restored = await prisma.productVariant.findUniqueOrThrow({
      where: { sku: demoVariant.sku },
      include: { stockPool: true },
    });
    expect(restored.price).toBe(demoVariant.price);
    expect(restored.stockPool.stock).toBe(demoVariant.stock);
    expect(await prisma.profile.findUniqueOrThrow({ where: { id: customerId } })).toMatchObject({
      role: 'customer',
      name: 'Siti Rahma',
    });
    expect(await prisma.address.count({ where: { userId: customerId } })).toBe(1);
    const landing = await prisma.pageContent.findFirstOrThrow({ where: { key: 'landing' } });
    expect(landing.value).toHaveProperty('hero');
    expect(
      await prisma.productImage.count({ where: { product: { slugId: demoProduct.slug.id } } }),
    ).toBe(1);

    expect(await resetDemoData()).toMatchObject({ orders: 0, products: 0, categories: 0 });
  });
});

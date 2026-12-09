import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/db';
import { addVariant, createPhysicalProduct, deleteTestCatalog } from '@test/factories/catalog';
import { deleteTestOrders, TEST_EMAIL_DOMAIN } from '@test/factories/orders';

import { placeOrder } from './checkout.service';

const BUYERS = 8;
let settingsBefore: unknown;

beforeAll(async () => {
  settingsBefore = (await prisma.setting.findUnique({ where: { key: 'shipping' } }))?.value;
  await prisma.setting.deleteMany({ where: { key: 'shipping' } });
});

afterAll(async () => {
  await deleteTestOrders();
  await prisma.cart.deleteMany({ where: { guestTokenHash: { startsWith: 'race-test-' } } });
  await deleteTestCatalog();
  if (settingsBefore) {
    await prisma.setting.create({ data: { key: 'shipping', value: settingsBefore } });
  }
});

/** A guest cart holding the lines, ready for checkout. */
async function cartWith(lines: { variantId: string; quantity: number }[]) {
  const guestTokenHash = `race-test-${randomUUID()}`;
  await prisma.cart.create({ data: { guestTokenHash, items: { create: lines } } });
  return { guestTokenHash };
}

function checkoutOf(owner: { guestTokenHash: string }) {
  return placeOrder({
    owner,
    userId: null,
    idempotencyKey: null,
    locale: 'id',
    contact: { email: `race${TEST_EMAIL_DOMAIN}`, name: 'Budi', phone: '+6281234567890' },
    shipping: {
      recipient: 'Budi',
      phone: '+6281234567890',
      line: 'Jl. Senopati 10',
      destination: {
        id: 17544,
        province: 'DKI JAKARTA',
        city: 'JAKARTA SELATAN',
        district: 'KEBAYORAN BARU',
        subdistrict: 'SELONG',
        postalCode: '12110',
      },
      courier: 'flat',
      service: 'FLAT',
    },
  });
}

/** Rejections must be the stock running out, as the cart or the stock update saw it. */
function expectOnlyStockFailures(results: PromiseSettledResult<unknown>[]): void {
  for (const result of results) {
    if (result.status === 'rejected') {
      expect(['OUT_OF_STOCK', 'CART_NOT_READY']).toContain(
        (result.reason as { code?: string }).code,
      );
    }
  }
}

describe('checkout under concurrency', () => {
  it('sells the last unit to exactly one of many buyers at once', async () => {
    const product = await createPhysicalProduct({}, { stock: 1 });
    const variant = product.variants[0];
    const carts = await Promise.all(
      Array.from({ length: BUYERS }, () =>
        cartWith([{ variantId: variant?.id ?? '', quantity: 1 }]),
      ),
    );

    const results = await Promise.allSettled(carts.map(checkoutOf));

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expectOnlyStockFailures(results);
    const pool = await prisma.stockPool.findUniqueOrThrow({ where: { id: variant?.stockPoolId } });
    expect(pool.stock).toBe(0);
    expect(await prisma.orderItem.count({ where: { variantId: variant?.id } })).toBe(1);
  });

  it('counts variants that share a stock pool together', async () => {
    const product = await createPhysicalProduct({}, { stock: 3 });
    const whole = product.variants[0];
    const ground = await addVariant(product.id, {
      sku: `GROUND-${randomUUID().slice(0, 8)}`,
      price: 85_000n,
      weightG: 250,
      stockPoolId: whole?.stockPoolId,
    });
    const carts = await Promise.all([
      cartWith([{ variantId: whole?.id ?? '', quantity: 2 }]),
      cartWith([{ variantId: ground.id, quantity: 2 }]),
      cartWith([
        { variantId: whole?.id ?? '', quantity: 1 },
        { variantId: ground.id, quantity: 1 },
      ]),
    ]);

    const results = await Promise.allSettled(carts.map(checkoutOf));

    expectOnlyStockFailures(results);
    const pool = await prisma.stockPool.findUniqueOrThrow({ where: { id: whole?.stockPoolId } });
    const sold = await prisma.orderItem.aggregate({
      where: { variantId: { in: [whole?.id ?? '', ground.id] } },
      _sum: { quantity: true },
    });
    expect(pool.stock).toBeGreaterThanOrEqual(0);
    expect((sold._sum.quantity ?? 0) + pool.stock).toBe(3);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  });
});

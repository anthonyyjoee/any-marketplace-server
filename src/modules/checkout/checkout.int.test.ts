import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/db';
import { hashCartToken } from '@/modules/cart/cart.cookie';
import {
  createDigitalProduct,
  createPhysicalProduct,
  deleteTestCatalog,
} from '@test/factories/catalog';
import { deleteTestOrders, TEST_EMAIL_DOMAIN } from '@test/factories/orders';

import { placeOrder } from './checkout.service';
import type { PlaceOrderInput } from './checkout.service';

/** The shipping settings from before (a developer's own), put back when the tests end. */
let settingsBefore: unknown;

beforeAll(async () => {
  settingsBefore = (await prisma.setting.findUnique({ where: { key: 'shipping' } }))?.value;
  // No origin: shipping is the flat rate for "elsewhere", Rp 35.000.
  await prisma.setting.deleteMany({ where: { key: 'shipping' } });
});

afterAll(async () => {
  await deleteTestOrders();
  await prisma.cart.deleteMany({ where: { guestTokenHash: { startsWith: 'checkout-test-' } } });
  await deleteTestCatalog();
  if (settingsBefore) {
    await prisma.setting.create({ data: { key: 'shipping', value: settingsBefore } });
  }
});

async function guestCart(lines: { variantId: string; quantity: number }[]) {
  const guestTokenHash = `checkout-test-${hashCartToken(randomUUID())}`;
  await prisma.cart.create({ data: { guestTokenHash, items: { create: lines } } });
  return { guestTokenHash };
}

function orderInput(owner: PlaceOrderInput['owner'], withShipping = true): PlaceOrderInput {
  return {
    owner,
    userId: null,
    idempotencyKey: null,
    locale: 'en',
    contact: { email: `guest${TEST_EMAIL_DOMAIN}`, name: 'Budi', phone: '+6281234567890' },
    shipping: withShipping
      ? {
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
        }
      : null,
  };
}

describe('placeOrder', () => {
  it('saves a pending order, takes the stock and holds it for 30 minutes', async () => {
    const product = await createPhysicalProduct({}, { stock: 5, price: 55_000n, weightG: 250 });
    const variant = product.variants[0];
    const owner = await guestCart([{ variantId: variant?.id ?? '', quantity: 2 }]);
    const startedAt = Date.now();

    const placed = await placeOrder(orderInput(owner));

    const order = await prisma.order.findUniqueOrThrow({
      where: { id: placed.id },
      include: { items: true, reservations: true },
    });
    expect(order).toMatchObject({
      status: 'pending_payment',
      subtotal: 110_000n,
      shippingCost: 35_000n,
      total: 145_000n,
      courier: 'flat',
      courierService: 'FLAT',
      shippingAddress: { city: 'JAKARTA SELATAN', rajaongkirDestinationId: 17544 },
      items: [
        { skuSnapshot: variant?.sku, priceSnapshot: 55_000n, quantity: 2, weightGSnapshot: 250 },
      ],
      reservations: [{ variantId: variant?.id, quantity: 2, releasedAt: null }],
    });
    expect(order.number).toMatch(/^INV-\d{8}-\d{4,}$/);
    const heldFor = (order.reservations[0]?.expiresAt.getTime() ?? 0) - startedAt;
    expect(heldFor).toBeGreaterThan(29 * 60_000);
    expect(heldFor).toBeLessThanOrEqual(31 * 60_000);
    const pool = await prisma.stockPool.findUniqueOrThrow({ where: { id: variant?.stockPoolId } });
    expect(pool.stock).toBe(3);
    const audit = await prisma.auditLog.findFirst({ where: { entityId: variant?.id } });
    expect(audit).toMatchObject({
      action: 'stock.update',
      before: { stock: 5 },
      after: { stock: 3, orderNumber: order.number },
    });
  });

  it('numbers orders one after another', async () => {
    const product = await createDigitalProduct();
    const variantId = product.variants[0]?.id ?? '';

    const first = await placeOrder(
      orderInput(await guestCart([{ variantId, quantity: 1 }]), false),
    );
    const second = await placeOrder(
      orderInput(await guestCart([{ variantId, quantity: 1 }]), false),
    );

    const sequence = (number: string) => Number(number.split('-')[2]);
    expect(sequence(second.number)).toBe(sequence(first.number) + 1);
  });

  it('places a digital-only order without shipping or reservations', async () => {
    const product = await createDigitalProduct();
    const owner = await guestCart([{ variantId: product.variants[0]?.id ?? '', quantity: 1 }]);

    const placed = await placeOrder(orderInput(owner, false));

    const order = await prisma.order.findUniqueOrThrow({
      where: { id: placed.id },
      include: { reservations: true },
    });
    expect(order).toMatchObject({
      shippingCost: 0n,
      total: 150_000n,
      shippingAddress: null,
      reservations: [],
    });
  });

  it('saves nothing when a line cannot be bought', async () => {
    const product = await createPhysicalProduct({}, { stock: 1 });
    const variant = product.variants[0];
    const owner = await guestCart([{ variantId: variant?.id ?? '', quantity: 2 }]);

    await expect(placeOrder(orderInput(owner))).rejects.toMatchObject({ code: 'CART_NOT_READY' });

    const pool = await prisma.stockPool.findUniqueOrThrow({ where: { id: variant?.stockPoolId } });
    expect(pool.stock).toBe(1);
    expect(await prisma.orderItem.count({ where: { variantId: variant?.id } })).toBe(0);
  });
});

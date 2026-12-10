import { randomUUID } from 'node:crypto';

import { afterAll, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/db';
import { decryptSecret, encryptSecret, fingerprintSecret } from '@/lib/encryption';
import { createDigitalProduct, deleteTestCatalog } from '@test/factories/catalog';
import { createOrder, deleteTestOrders } from '@test/factories/orders';

import { assignLicenseKeys, getLowKeyStock } from './downloads.keys.service';

afterAll(async () => {
  await deleteTestOrders();
  await deleteTestCatalog();
});

/** A license-key product with `count` keys in its pool. */
async function keyProduct(count: number) {
  const product = await createDigitalProduct({ digitalDelivery: 'license_key' });
  const keys = Array.from({ length: count }, () => `KEY-${randomUUID()}`);
  await prisma.licenseKey.createMany({
    data: keys.map((key) => ({
      productId: product.id,
      keyEncrypted: encryptSecret(key),
      keyHash: fingerprintSecret(key),
    })),
  });
  return { product, variantId: product.variants[0]?.id ?? '' };
}

async function paidOrder(productId: string, variantId: string, quantity: number) {
  const order = await createOrder([{ variantId, productId, price: 99_000n, quantity }], {
    status: 'paid',
  });
  await prisma.orderItem.updateMany({ where: { orderId: order.id }, data: { type: 'digital' } });
  return order;
}

const keysOf = (orderId: string) =>
  prisma.licenseKey.findMany({ where: { orderItem: { orderId } } });

describe('assignLicenseKeys', () => {
  it('gives one key per unit, once, and never one key to two orders', async () => {
    const { product, variantId } = await keyProduct(3);
    const first = await paidOrder(product.id, variantId, 2);
    const second = await paidOrder(product.id, variantId, 2);
    const now = new Date();

    await prisma.$transaction((tx) => assignLicenseKeys(tx, first.id, now));
    await prisma.$transaction((tx) => assignLicenseKeys(tx, first.id, now));
    const result = await prisma.$transaction((tx) => assignLicenseKeys(tx, second.id, now));

    const [firstKeys, secondKeys] = await Promise.all([keysOf(first.id), keysOf(second.id)]);
    expect(firstKeys).toHaveLength(2);
    expect(secondKeys).toHaveLength(1);
    expect(firstKeys.every((key) => key.assignedAt !== null)).toBe(true);
    expect(decryptSecret(firstKeys[0]?.keyEncrypted ?? '')).toMatch(/^KEY-/);
    expect(result.short).toEqual([{ orderItemId: second.items[0]?.id, missing: 1 }]);
    expect(result.low).toEqual([{ productId: product.id, left: 0 }]);
  });

  it('gives the missing keys later, once the pool has them', async () => {
    const { product, variantId } = await keyProduct(1);
    const order = await paidOrder(product.id, variantId, 2);
    await prisma.$transaction((tx) => assignLicenseKeys(tx, order.id, new Date()));
    await prisma.licenseKey.create({
      data: {
        productId: product.id,
        keyEncrypted: encryptSecret('LATE-KEY'),
        keyHash: fingerprintSecret(`LATE-KEY-${randomUUID()}`),
      },
    });

    const result = await prisma.$transaction((tx) => assignLicenseKeys(tx, order.id, new Date()));

    expect(result.short).toEqual([]);
    expect(await keysOf(order.id)).toHaveLength(2);
  });
});

describe('getLowKeyStock', () => {
  it('counts the unused keys left for the order’s products, as they are now', async () => {
    const { product, variantId } = await keyProduct(11);
    const order = await paidOrder(product.id, variantId, 2);
    await prisma.$transaction((tx) => assignLicenseKeys(tx, order.id, new Date()));

    expect(await getLowKeyStock(order.id)).toEqual([
      {
        productId: product.id,
        name: { id: product.nameId, en: product.nameEn },
        left: 9,
      },
    ]);

    await prisma.licenseKey.create({
      data: {
        productId: product.id,
        keyEncrypted: encryptSecret('TOP-UP'),
        keyHash: fingerprintSecret(`TOP-UP-${randomUUID()}`),
      },
    });
    expect(await getLowKeyStock(order.id)).toEqual([]);
  });
});

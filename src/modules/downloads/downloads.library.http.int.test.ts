import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { prisma } from '@/lib/db';
import { encryptSecret, fingerprintSecret } from '@/lib/encryption';
import type { SignedInUser } from '@test/factories/auth';
import { createSignedInUser, deleteUser } from '@test/factories/auth';
import { createDigitalProduct, deleteTestCatalog } from '@test/factories/catalog';
import { createOrder, deleteTestOrders } from '@test/factories/orders';

import { assignLicenseKeys } from './downloads.keys.service';
import { createDownloads } from './downloads.service';

const app = createApp();
let me: SignedInUser;
let other: SignedInUser;

beforeAll(async () => {
  [me, other] = await Promise.all([createSignedInUser(), createSignedInUser()]);
});

afterAll(async () => {
  await deleteTestOrders();
  await deleteTestCatalog();
  await Promise.all([deleteUser(me.id), deleteUser(other.id)]);
});

/** An order of `userId` for one digital product, delivered as a paid order would be. */
async function digitalOrder(
  userId: string,
  delivery: 'file' | 'license_key',
  status: 'paid' | 'refunded',
  paidAt: Date,
) {
  const product = await createDigitalProduct({ digitalDelivery: delivery });
  if (delivery === 'file') {
    await prisma.digitalAsset.create({
      data: {
        productId: product.id,
        storageKey: `digital/${randomUUID()}.pdf`,
        filename: 'Resep.pdf',
        sizeBytes: 1024n,
      },
    });
  } else {
    const key = `KEY-${randomUUID()}`;
    await prisma.licenseKey.create({
      data: {
        productId: product.id,
        keyEncrypted: encryptSecret(key),
        keyHash: fingerprintSecret(key),
      },
    });
  }
  const variantId = product.variants[0]?.id ?? '';
  const order = await createOrder(
    [{ variantId, productId: product.id, price: 150_000n, quantity: delivery === 'file' ? 1 : 2 }],
    { userId, status, paidAt },
  );
  await prisma.orderItem.updateMany({ where: { orderId: order.id }, data: { type: 'digital' } });
  await prisma.$transaction(async (tx) => {
    await createDownloads(tx, order.id);
    await assignLicenseKeys(tx, order.id, paidAt);
  });
  return order;
}

const library = (query = '', user?: SignedInUser) => {
  const req = request(app).get(`/api/v1/me/library${query}`);
  return user ? req.set('authorization', `Bearer ${user.accessToken}`) : req;
};

describe('GET /api/v1/me/library', () => {
  it('lists the files and keys of my paid orders, the latest bought first', async () => {
    const ebook = await digitalOrder(me.id, 'file', 'paid', new Date('2026-12-01T00:00:00Z'));
    const software = await digitalOrder(
      me.id,
      'license_key',
      'paid',
      new Date('2026-12-02T00:00:00Z'),
    );
    await digitalOrder(me.id, 'file', 'refunded', new Date('2026-12-03T00:00:00Z'));
    await digitalOrder(other.id, 'file', 'paid', new Date('2026-12-04T00:00:00Z'));

    const res = await library('?locale=en', me);

    expect(res.status).toBe(200);
    const body = res.body as {
      data: { orderNumber: string; keys: string[]; files: { url: string }[] }[];
      meta: { total: number };
    };
    expect(body.meta.total).toBe(2);
    expect(body.data.map((item) => item.orderNumber)).toEqual([software.number, ebook.number]);
    expect(body.data[0]).toMatchObject({
      name: 'Gayo Coffee',
      quantity: 2,
      files: [],
      downloads: null,
      missingKeys: 1,
    });
    expect(body.data[0]?.keys).toEqual([expect.stringMatching(/^KEY-/)]);
    expect(body.data[1]).toMatchObject({
      paidAt: '2026-12-01T00:00:00.000Z',
      files: [{ filename: 'Resep.pdf' }],
      downloads: { used: 0, max: 5 },
      keys: [],
      missingKeys: 0,
    });
    expect(body.data[1]?.files[0]?.url).toMatch(/\/api\/v1\/downloads\//);
  });

  it('needs a signed-in customer', async () => {
    expect((await library()).status).toBe(401);
  });
});

import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { prisma } from '@/lib/db';
import { setStorage } from '@/providers/storage/storage';
import { createDigitalProduct, deleteTestCatalog } from '@test/factories/catalog';
import { createOrder, deleteTestOrders } from '@test/factories/orders';
import { createFakeStorage } from '@test/fakes/storage';

import { createDownloads } from './downloads.service';
import { downloadToken } from './downloads.tokens';

const app = createApp();

beforeEach(() => {
  setStorage(createFakeStorage());
});

afterEach(() => {
  setStorage(undefined);
});

afterAll(async () => {
  await deleteTestOrders();
  await deleteTestCatalog();
});

/** A paid order for an e-book with one file, its downloads opened, and the file's link path. */
async function paidEbook() {
  const product = await createDigitalProduct();
  const variant = product.variants[0];
  const file = await prisma.digitalAsset.create({
    data: {
      productId: product.id,
      storageKey: `digital/${randomUUID()}.pdf`,
      filename: 'Resep.pdf',
      sizeBytes: 1024n,
    },
  });
  const order = await createOrder(
    [{ variantId: variant?.id ?? '', productId: product.id, price: 150_000n }],
    { status: 'paid' },
  );
  await prisma.orderItem.updateMany({ where: { orderId: order.id }, data: { type: 'digital' } });
  await prisma.$transaction((tx) => createDownloads(tx, order.id));
  await prisma.$transaction((tx) => createDownloads(tx, order.id));
  const download = await prisma.download.findFirstOrThrow({
    where: { orderItem: { orderId: order.id } },
  });
  const path = `/api/v1/downloads/${downloadToken({ downloadId: download.id, fileId: file.id })}`;
  return { order, download, file, path };
}

describe('GET /api/v1/downloads/:token', () => {
  it('redirects to the file 5 times, then refuses', async () => {
    const { file, download, path } = await paidEbook();

    const allowed = [];
    for (let i = 0; i < 5; i += 1) allowed.push(await request(app).get(path));
    const sixth = await request(app).get(path);

    for (const res of allowed) {
      expect(res.status).toBe(302);
      expect(res.headers.location).toBe(
        `https://images.example.test/signed/${file.storageKey}?expires=900`,
      );
      expect(res.headers['cache-control']).toBe('no-store');
    }
    expect(sixth.status).toBe(403);
    expect(sixth.body).toMatchObject({ error: { code: 'DOWNLOAD_LIMIT_REACHED' } });
    const saved = await prisma.download.findUniqueOrThrow({ where: { id: download.id } });
    expect(saved).toMatchObject({ count: 5, max: 5 });
    expect(saved.lastAt).not.toBeNull();
  });

  it('never counts more than the limit under simultaneous requests', async () => {
    const { download, path } = await paidEbook();

    const responses = await Promise.all(Array.from({ length: 8 }, () => request(app).get(path)));

    expect(responses.filter((res) => res.status === 302)).toHaveLength(5);
    const saved = await prisma.download.findUniqueOrThrow({ where: { id: download.id } });
    expect(saved.count).toBe(5);
  });

  it('answers HEAD without counting a download', async () => {
    const { download, path } = await paidEbook();

    const res = await request(app).head(path);

    expect(res.status).toBe(204);
    const saved = await prisma.download.findUniqueOrThrow({ where: { id: download.id } });
    expect(saved.count).toBe(0);
  });

  it('is not found for a changed token or a refunded order', async () => {
    const { order, path } = await paidEbook();

    const changed = await request(app).get(`${path.slice(0, -2)}xx`);
    await prisma.order.update({ where: { id: order.id }, data: { status: 'refunded' } });
    const refunded = await request(app).get(path);

    expect(changed.status).toBe(404);
    expect(refunded.status).toBe(404);
  });
});

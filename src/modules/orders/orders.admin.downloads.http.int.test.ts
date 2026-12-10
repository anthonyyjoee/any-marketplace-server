import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { prisma } from '@/lib/db';
import type { SignedInUser } from '@test/factories/auth';
import { createSignedInAdmin, createSignedInUser, deleteUser } from '@test/factories/auth';
import { createDigitalProduct, deleteTestCatalog } from '@test/factories/catalog';
import { createOrder, deleteTestOrders } from '@test/factories/orders';

const app = createApp();
let admin: SignedInUser;
let customer: SignedInUser;
let number: string;
let itemId: string;

beforeAll(async () => {
  [admin, customer] = await Promise.all([createSignedInAdmin(), createSignedInUser()]);
  const product = await createDigitalProduct();
  const order = await createOrder(
    [{ variantId: product.variants[0]?.id ?? '', productId: product.id, price: 150_000n }],
    { status: 'completed', paidAt: new Date() },
  );
  const [item] = order.items;
  if (!item) throw new Error('The order has no item');
  await prisma.orderItem.update({ where: { id: item.id }, data: { type: 'digital' } });
  await prisma.download.create({
    data: { orderItemId: item.id, count: 5, max: 5, lastAt: new Date() },
  });
  number = order.number;
  itemId = item.id;
});

afterAll(async () => {
  await deleteTestOrders();
  await deleteTestCatalog();
  await Promise.all([deleteUser(admin.id), deleteUser(customer.id)]);
});

const reset = (path: string, user: SignedInUser = admin) =>
  request(app)
    .post(`/api/v1/admin/orders/${path}/downloads/reset`)
    .set('authorization', `Bearer ${user.accessToken}`);

type Body = {
  data: {
    items: { id: string; downloads: { used: number; max: number } | null }[];
    history: { action: string; before: unknown; after: unknown }[];
  };
};

describe('POST /api/v1/admin/orders/:number/items/:itemId/downloads/reset', () => {
  it('shows the downloads used on the order', async () => {
    const res = await request(app)
      .get(`/api/v1/admin/orders/${number}`)
      .set('authorization', `Bearer ${admin.accessToken}`);

    expect((res.body as Body).data.items).toMatchObject([
      { id: itemId, downloads: { used: 5, max: 5 } },
    ]);
  });

  it('gives the item its downloads back and records who did it', async () => {
    const res = await reset(`${number}/items/${itemId}`);

    expect(res.status).toBe(200);
    const { items, history } = (res.body as Body).data;
    expect(items).toMatchObject([{ id: itemId, downloads: { used: 0, max: 5 } }]);
    expect(history).toContainEqual(
      expect.objectContaining({
        action: 'download.reset',
        before: { itemId, used: 5 },
        after: { itemId, used: 0 },
      }),
    );
  });

  it('returns 404 for an item that is not the order’s', async () => {
    const res = await reset(`${number}/items/00000000-0000-4000-8000-000000000000`);

    expect(res.status).toBe(404);
    expect((res.body as { error: { code: string } }).error.code).toBe('NOT_FOUND');
  });

  it('refuses customers and bad ids', async () => {
    const asCustomer = await reset(`${number}/items/${itemId}`, customer);
    const badId = await reset(`${number}/items/not-a-uuid`);

    expect(asCustomer.status).toBe(403);
    expect(badId.status).toBe(400);
  });
});

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import type { SignedInUser } from '@test/factories/auth';
import { createSignedInUser, deleteUser } from '@test/factories/auth';
import { createPhysicalProduct, deleteTestCatalog } from '@test/factories/catalog';
import { createOrder, deleteTestOrders } from '@test/factories/orders';

const app = createApp();
let owner: SignedInUser;
let other: SignedInUser;

beforeAll(async () => {
  [owner, other] = await Promise.all([createSignedInUser(), createSignedInUser()]);
});

afterAll(async () => {
  await deleteTestOrders();
  await deleteTestCatalog();
  await Promise.all([deleteUser(owner.id), deleteUser(other.id)]);
});

async function orderOf(userId: string, createdAt: Date) {
  const product = await createPhysicalProduct();
  const line = {
    variantId: product.variants[0]?.id ?? '',
    productId: product.id,
    price: 85_000n,
    quantity: 2,
  };
  return createOrder([line], { userId, createdAt });
}

const get = (path: string, user?: SignedInUser) => {
  const req = request(app).get(`/api/v1/me/orders${path}`);
  return user ? req.set('authorization', `Bearer ${user.accessToken}`) : req;
};

describe('GET /api/v1/me/orders', () => {
  it('lists only my orders, newest first, a page at a time', async () => {
    const older = await orderOf(owner.id, new Date('2026-12-01T00:00:00Z'));
    const newer = await orderOf(owner.id, new Date('2026-12-02T00:00:00Z'));
    await orderOf(other.id, new Date('2026-12-03T00:00:00Z'));

    const first = await get('?pageSize=1&locale=en', owner);
    const second = await get('?pageSize=1&page=2', owner);

    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({
      data: [
        {
          number: newer.number,
          status: 'pending_payment',
          total: 190_000,
          itemCount: 2,
          firstItemName: 'Gayo Coffee',
        },
      ],
      meta: { page: 1, pageSize: 1, total: 2 },
    });
    expect(second.body).toMatchObject({
      data: [{ number: older.number, firstItemName: 'Kopi Gayo' }],
    });
  });

  it('needs a signed-in customer', async () => {
    expect((await get('')).status).toBe(401);
  });
});

describe('GET /api/v1/me/orders/:number', () => {
  it('shows an order of mine with its items, totals and payment', async () => {
    const order = await orderOf(owner.id, new Date());

    const res = await get(`/${order.number}?locale=en`, owner);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      data: {
        number: order.number,
        status: 'pending_payment',
        items: [
          {
            type: 'physical',
            name: 'Gayo Coffee',
            sku: 'KOPI-TEST',
            price: 85_000,
            quantity: 2,
            total: 170_000,
          },
        ],
        subtotal: 170_000,
        shippingCost: 20_000,
        total: 190_000,
        invoiceAvailable: false,
      },
    });
  });

  it('is not found for another customer’s order or one that doesn’t exist', async () => {
    const order = await orderOf(owner.id, new Date());

    const [others, missing] = await Promise.all([
      get(`/${order.number}`, other),
      get('/INV-19990101-0001', owner),
    ]);

    expect(others.status).toBe(404);
    expect(missing.status).toBe(404);
  });
});

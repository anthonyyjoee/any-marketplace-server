import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { prisma } from '@/lib/db';
import type { SignedInUser } from '@test/factories/auth';
import { createSignedInAdmin, createSignedInUser, deleteUser } from '@test/factories/auth';
import { createPhysicalProduct, deleteTestCatalog } from '@test/factories/catalog';
import { createOrder, deleteTestOrders } from '@test/factories/orders';
import { createAuthUser, deleteAuthUser } from '@test/factories/users';

const app = createApp();
let admin: SignedInUser;
let customer: SignedInUser;
/** In every customer's name, so a search finds only this file's customers. */
const run = randomUUID().slice(0, 8);
let ani: string;
let budi: string;
let line: { variantId: string; productId: string; price: bigint };

beforeAll(async () => {
  [admin, customer, ani, budi] = await Promise.all([
    createSignedInAdmin(),
    createSignedInUser(),
    createAuthUser({ name: `Ani ${run}` }),
    createAuthUser({ name: `Budi ${run}`, locale: 'en' }),
  ]);
  await prisma.profile.update({ where: { id: ani }, data: { phone: '+6281234567890' } });
  const product = await createPhysicalProduct();
  line = { variantId: product.variants[0]?.id ?? '', productId: product.id, price: 80_000n };
});

afterAll(async () => {
  await deleteTestOrders();
  await deleteTestCatalog();
  await Promise.all([
    deleteUser(admin.id),
    deleteUser(customer.id),
    deleteAuthUser(ani),
    deleteAuthUser(budi),
  ]);
});

const get = (path: string, user: SignedInUser | null = admin) => {
  const req = request(app).get(`/api/v1/admin/customers${path}`);
  return user ? req.set('authorization', `Bearer ${user.accessToken}`) : req;
};

type ListBody = { data: { id: string }[] };
const idsIn = (res: { body: unknown }) => (res.body as ListBody).data.map(({ id }) => id);

describe('GET /api/v1/admin/customers', () => {
  it('lists customers with what they ordered, spent and were refunded', async () => {
    const paid = await createOrder([line], {
      userId: budi,
      status: 'paid',
      paidAt: new Date('2026-12-09T03:00:00Z'),
      createdAt: new Date('2026-12-09T02:00:00Z'),
    });
    await createOrder([line], { userId: budi, createdAt: new Date('2026-12-10T02:00:00Z') });
    const payment = await prisma.payment.create({
      data: {
        orderId: paid.id,
        provider: 'fake',
        providerRef: randomUUID(),
        status: 'paid',
        amount: 100_000n,
      },
    });
    await prisma.refund.create({
      data: {
        paymentId: payment.id,
        amount: 10_000n,
        reason: 'x',
        method: 'manual_bank_transfer',
        status: 'succeeded',
      },
    });

    const res = await get(`?q=${run}&sort=totalSpent:desc`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      data: [
        {
          id: budi,
          name: `Budi ${run}`,
          email: `${budi}@users.test`,
          phone: null,
          locale: 'en',
          orderCount: 2,
          totalSpent: 90_000,
          lastOrderAt: '2026-12-10T02:00:00.000Z',
        },
        { id: ani, orderCount: 0, totalSpent: 0, lastOrderAt: null },
      ],
      meta: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
    });
  });

  it('searches phone numbers and emails, and leaves admins out', async () => {
    expect(idsIn(await get('?q=81234567890'))).toContain(ani);
    expect(idsIn(await get(`?q=${budi}`))).toEqual([budi]);
    expect(idsIn(await get(`?q=${admin.email}`))).toEqual([]);
  });

  it('takes % and _ in a search as themselves', async () => {
    expect(idsIn(await get(`?q=${encodeURIComponent(`%${run}`)}`))).toEqual([]);
  });

  it('refuses guests, customers and unknown sorts', async () => {
    expect((await get('', null)).status).toBe(401);
    expect((await get('', customer)).status).toBe(403);
    expect((await get('?sort=name')).body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
  });
});

describe('GET /api/v1/admin/customers/:id', () => {
  it('gives the customer with their addresses and latest orders', async () => {
    const order = await createOrder([line], { userId: ani, name: `Ani ${run}` });
    await prisma.address.create({
      data: {
        userId: ani,
        recipient: 'Ani',
        phone: '+6281234567890',
        province: 'DKI Jakarta',
        city: 'Jakarta Selatan',
        district: 'Kebayoran Baru',
        postalCode: '12110',
        line: 'Jl. Melawai 1',
        rajaongkirDestinationId: 17_473,
      },
    });

    const res = await get(`/${ani}`);

    expect(res.body).toMatchObject({
      data: {
        id: ani,
        name: `Ani ${run}`,
        orderCount: 1,
        addresses: [{ recipient: 'Ani', destination: { city: 'Jakarta Selatan' } }],
        recentOrders: [{ number: order.number, customer: { isGuest: false } }],
      },
    });
  });

  it('is not found for an admin or an unknown id', async () => {
    expect((await get(`/${admin.id}`)).body).toMatchObject({ error: { code: 'NOT_FOUND' } });
    expect((await get(`/${randomUUID()}`)).status).toBe(404);
    expect((await get('/42')).status).toBe(400);
  });
});

describe('GET /api/v1/admin/orders?customerId=', () => {
  it('lists only that customer’s orders', async () => {
    const order = await createOrder([line], { userId: budi });
    await createOrder([line], { name: `Budi ${run}` });

    const res = await request(app)
      .get(`/api/v1/admin/orders?customerId=${budi}&pageSize=1`)
      .set('authorization', `Bearer ${admin.accessToken}`);

    expect(res.body).toMatchObject({
      data: [{ number: order.number }],
      meta: { total: 3 },
    });
  });
});

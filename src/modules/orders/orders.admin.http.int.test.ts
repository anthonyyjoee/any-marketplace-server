import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { prisma } from '@/lib/db';
import type { SignedInUser } from '@test/factories/auth';
import { createSignedInAdmin, createSignedInUser, deleteUser } from '@test/factories/auth';
import { createPhysicalProduct, deleteTestCatalog } from '@test/factories/catalog';
import { createOrder, deleteTestOrders } from '@test/factories/orders';

const app = createApp();
let admin: SignedInUser;
let customer: SignedInUser;
let line: { variantId: string; productId: string; price: bigint; quantity: number };
/** In every order's name, so a search finds only this file's orders. */
const run = randomUUID().slice(0, 8);

beforeAll(async () => {
  [admin, customer] = await Promise.all([createSignedInAdmin(), createSignedInUser()]);
  const product = await createPhysicalProduct();
  line = {
    variantId: product.variants[0]?.id ?? '',
    productId: product.id,
    price: 50_000n,
    quantity: 1,
  };
});

afterAll(async () => {
  await deleteTestOrders();
  await deleteTestCatalog();
  await Promise.all([deleteUser(admin.id), deleteUser(customer.id)]);
});

type ListBody = { data: { number: string }[] };

/** The order numbers on a page of the list, in order. */
const numbersIn = (res: { body: unknown }) =>
  (res.body as ListBody).data.map(({ number }) => number);

const get = (path: string, user: SignedInUser | null = admin) => {
  const req = request(app).get(`/api/v1/admin/orders${path}`);
  return user ? req.set('authorization', `Bearer ${user.accessToken}`) : req;
};

describe('GET /api/v1/admin/orders', () => {
  it('filters by status, contents and Jakarta day, and searches names and numbers', async () => {
    const paid = await createOrder([{ ...line, quantity: 3 }], {
      name: `Ani ${run}`,
      status: 'paid',
      paidAt: new Date('2026-12-09T03:00:00Z'),
      // 00:30 on 10 December in Jakarta.
      createdAt: new Date('2026-12-09T17:30:00Z'),
      userId: customer.id,
    });
    const digital = await createOrder([line], {
      name: `Budi ${run}`,
      createdAt: new Date('2026-12-08T10:00:00Z'),
    });
    await prisma.orderItem.updateMany({
      where: { orderId: digital.id },
      data: { type: 'digital' },
    });

    const byStatus = await get(`?q=${run}&status=paid`);
    const byContents = await get(`?q=${run}&type=digital`);
    const byDay = await get(`?q=${run}&from=2026-12-10&to=2026-12-10`);
    const byNumber = await get(`?q=${digital.number.slice(5, 18)}`);

    expect(byStatus.status).toBe(200);
    expect(byStatus.body).toEqual({
      data: [
        {
          number: paid.number,
          status: 'paid',
          createdAt: '2026-12-09T17:30:00.000Z',
          paidAt: '2026-12-09T03:00:00.000Z',
          customer: { name: `Ani ${run}`, email: paid.email, isGuest: false },
          total: 170_000,
          itemCount: 3,
          contents: 'physical',
        },
      ],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    });
    expect(byContents.body).toMatchObject({
      data: [{ number: digital.number, contents: 'digital' }],
    });
    expect(numbersIn(byDay)).toEqual([paid.number]);
    expect(numbersIn(byNumber)).toEqual([digital.number]);
  });

  it('sorts by total and pages through the results', async () => {
    const name = `Citra ${randomUUID().slice(0, 8)}`;
    const small = await createOrder([line], { name });
    const large = await createOrder([{ ...line, quantity: 4 }], { name });

    const first = await get(`?q=${name}&sort=total:desc&pageSize=1`);
    const second = await get(`?q=${name}&sort=total:desc&pageSize=1&page=2`);

    expect(numbersIn(first)).toEqual([large.number]);
    expect(second.body).toMatchObject({
      data: [{ number: small.number }],
      meta: { page: 2, pageSize: 1, total: 2, totalPages: 2 },
    });
  });

  it('refuses guests, customers and unknown filters', async () => {
    expect((await get('', null)).status).toBe(401);
    expect((await get('', customer)).status).toBe(403);
    expect((await get('?status=lost')).body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
    expect((await get('?from=10-12-2026')).body).toMatchObject({
      error: { code: 'VALIDATION_ERROR' },
    });
  });
});

describe('GET /api/v1/admin/orders/:number', () => {
  it('gives the customer, items in both languages, payment, notes and history', async () => {
    const order = await createOrder([{ ...line, quantity: 2 }], {
      name: `Dewi ${run}`,
      status: 'paid',
      notes: 'Bungkus kado',
      courier: 'jne',
      courierService: 'REG',
      shippingAddress: {
        recipient: 'Dewi',
        phone: '+6281234567890',
        line: 'Jl. Senopati 10',
        province: 'DKI JAKARTA',
        city: 'JAKARTA SELATAN',
        district: 'KEBAYORAN BARU',
        subdistrict: 'SELONG',
        postalCode: '12110',
        rajaongkirDestinationId: 17_000,
      },
    });
    await prisma.payment.create({
      data: {
        orderId: order.id,
        provider: 'fake',
        providerRef: `fake-${randomUUID()}`,
        status: 'paid',
        amount: order.total,
        method: 'QRIS',
        paidAt: new Date('2026-12-10T03:05:00Z'),
      },
    });
    await prisma.auditLog.create({
      data: {
        entity: 'order',
        entityId: order.id,
        action: 'status.update',
        before: { status: 'pending_payment' },
        after: { status: 'paid' },
        createdAt: new Date('2026-12-10T03:05:00Z'),
      },
    });

    const res = await get(`/${order.number}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      data: {
        number: order.number,
        status: 'paid',
        customer: {
          userId: null,
          name: `Dewi ${run}`,
          email: order.email,
          phone: '+6281234567890',
        },
        items: [
          {
            productId: line.productId,
            type: 'physical',
            name: { id: 'Kopi Gayo', en: 'Gayo Coffee' },
            options: [],
            sku: 'KOPI-TEST',
            price: 50_000,
            quantity: 2,
            total: 100_000,
            weightG: 250,
          },
        ],
        subtotal: 100_000,
        shippingCost: 20_000,
        total: 120_000,
        shipping: {
          address: { recipient: 'Dewi', city: 'JAKARTA SELATAN', subdistrict: 'SELONG' },
          courier: 'jne',
          service: 'REG',
          trackingNo: null,
        },
        payment: { provider: 'fake', status: 'paid', method: 'QRIS', amount: 120_000 },
        notes: 'Bungkus kado',
        history: [
          {
            action: 'status.update',
            before: { status: 'pending_payment' },
            after: { status: 'paid' },
            actor: null,
            at: '2026-12-10T03:05:00.000Z',
          },
        ],
      },
    });
    expect(JSON.stringify(res.body)).not.toContain('rajaongkirDestinationId');
  });

  it('answers 404 for an order that doesn’t exist', async () => {
    const res = await get('/INV-19990101-0001');

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: { code: 'NOT_FOUND' } });
  });
});

describe('PATCH /api/v1/admin/orders/:number/status', () => {
  const patch = (number: string, body: object, user: SignedInUser = admin) =>
    request(app)
      .patch(`/api/v1/admin/orders/${number}/status`)
      .set('authorization', `Bearer ${user.accessToken}`)
      .send(body);

  it('moves a paid order to processing and records the admin in its history', async () => {
    const order = await createOrder([line], { status: 'paid' });

    const res = await patch(order.number, { status: 'processing' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      data: {
        status: 'processing',
        nextStatuses: [],
        history: [
          {
            action: 'status.update',
            before: { status: 'paid' },
            after: { status: 'processing' },
            actor: { id: admin.id, name: 'Test Admin' },
          },
        ],
      },
    });
  });

  it('refuses a change the status doesn’t allow, and statuses with their own action', async () => {
    const order = await createOrder([line], { status: 'paid' });

    const skipShipping = await patch(order.number, { status: 'completed' });
    const ship = await patch(order.number, { status: 'shipped' });

    expect(skipShipping.status).toBe(409);
    expect(skipShipping.body).toMatchObject({
      error: { code: 'INVALID_STATUS_TRANSITION', details: { from: 'paid', to: 'completed' } },
    });
    expect(ship.body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
    expect((await get(`/${order.number}`)).body).toMatchObject({
      data: { status: 'paid', history: [] },
    });
  });

  it('is for admins only', async () => {
    const order = await createOrder([line], { status: 'paid' });

    expect((await patch(order.number, { status: 'processing' }, customer)).status).toBe(403);
  });
});

describe('POST /api/v1/admin/orders/:number/ship', () => {
  const ship = (number: string, body: object) =>
    request(app)
      .post(`/api/v1/admin/orders/${number}/ship`)
      .set('authorization', `Bearer ${admin.accessToken}`)
      .send(body);

  it('ships a paid order with its tracking number and another courier', async () => {
    const order = await createOrder([line], {
      status: 'paid',
      courier: 'flat',
      courierService: 'FLAT',
    });

    const res = await ship(order.number, {
      trackingNo: ' JNE123 ',
      courier: 'JNE',
      service: 'REG',
    });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      data: {
        status: 'shipped',
        canShip: false,
        nextStatuses: ['delivered', 'completed'],
        history: [
          { before: { status: 'paid' }, after: { status: 'shipped', trackingNo: 'JNE123' } },
        ],
      },
    });
    const saved = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(saved).toMatchObject({ trackingNo: 'JNE123', courier: 'jne', courierService: 'REG' });
    expect(saved.shippedAt).toBeInstanceOf(Date);
  });

  it('refuses an unpaid order, a courier it doesn’t know and a tracking number with spaces', async () => {
    const order = await createOrder([line]);

    const unpaid = await ship(order.number, { trackingNo: 'JNE123' });
    const pigeon = await ship(order.number, { trackingNo: 'JNE123', courier: 'pigeon' });
    const spaced = await ship(order.number, { trackingNo: 'JNE 123' });

    expect(unpaid.status).toBe(409);
    expect(unpaid.body).toMatchObject({ error: { code: 'INVALID_STATUS_TRANSITION' } });
    expect(pigeon.body).toMatchObject({
      error: { code: 'VALIDATION_ERROR', details: [{ path: 'body.courier' }] },
    });
    expect(spaced.body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
  });
});

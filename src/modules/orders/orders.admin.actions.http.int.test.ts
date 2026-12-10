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

const get = (path: string) =>
  request(app)
    .get(`/api/v1/admin/orders${path}`)
    .set('authorization', `Bearer ${admin.accessToken}`);

const post = (path: string, body: object = {}) =>
  request(app)
    .post(`/api/v1/admin/orders${path}`)
    .set('authorization', `Bearer ${admin.accessToken}`)
    .send(body);

const ADDRESS = {
  recipient: 'Dewi',
  phone: '+6281234567890',
  line: 'Jl. Senopati 10',
  province: 'DKI JAKARTA',
  city: 'JAKARTA SELATAN',
  district: 'KEBAYORAN BARU',
  subdistrict: 'SELONG',
  postalCode: '12110',
  rajaongkirDestinationId: 17_000,
};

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
  const ship = (number: string, body: object) => post(`/${number}/ship`, body);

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

describe('PUT /api/v1/admin/orders/:number/notes', () => {
  const put = (number: string, body: object) =>
    request(app)
      .put(`/api/v1/admin/orders/${number}/notes`)
      .set('authorization', `Bearer ${admin.accessToken}`)
      .send(body);

  it('saves the notes, and removes them when empty', async () => {
    const order = await createOrder([line]);

    const saved = await put(order.number, { notes: '  Bungkus kado  ' });
    const removed = await put(order.number, { notes: '' });

    expect(saved.body).toMatchObject({ data: { notes: 'Bungkus kado' } });
    expect(removed.body).toMatchObject({ data: { notes: null } });
  });

  it('refuses notes that are too long', async () => {
    const order = await createOrder([line]);

    const res = await put(order.number, { notes: 'x'.repeat(2001) });

    expect(res.body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
  });
});

describe('POST /api/v1/admin/orders/:number/cancel', () => {
  it('cancels an unpaid order and records the admin', async () => {
    const order = await createOrder([line]);

    const res = await post(`/${order.number}/cancel`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      data: {
        status: 'cancelled',
        canCancel: false,
        history: [{ after: { status: 'cancelled' }, actor: { id: admin.id } }],
      },
    });
  });

  it('refuses a paid order, which is refunded instead', async () => {
    const order = await createOrder([line], { status: 'paid' });

    const res = await post(`/${order.number}/cancel`);

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({
      error: { code: 'INVALID_STATUS_TRANSITION', details: { from: 'paid', to: 'cancelled' } },
    });
  });
});

describe('GET /api/v1/admin/orders/:number/packing-slip', () => {
  it('lists what goes in the parcel and where it goes, without digital items', async () => {
    const order = await createOrder([{ ...line, quantity: 3 }, line], {
      status: 'paid',
      shippingAddress: ADDRESS,
      courier: 'jne',
      courierService: 'REG',
      notes: 'Bungkus kado',
    });
    const [, second] = order.items;
    await prisma.orderItem.update({ where: { id: second?.id }, data: { type: 'digital' } });

    const res = await get(`/${order.number}/packing-slip`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      data: {
        number: order.number,
        shipTo: { recipient: 'Dewi', postalCode: '12110' },
        courier: 'jne',
        service: 'REG',
        trackingNo: null,
        items: [{ name: { id: 'Kopi Gayo' }, sku: 'KOPI-TEST', quantity: 3, weightG: 250 }],
        totalWeightG: 750,
        notes: 'Bungkus kado',
      },
    });
  });

  it('has nothing to pack for an unpaid order', async () => {
    const order = await createOrder([line], { shippingAddress: ADDRESS });

    expect((await get(`/${order.number}/packing-slip`)).status).toBe(409);
  });
});

describe('admin order actions', () => {
  it('are for admins only', async () => {
    const order = await createOrder([line]);

    const res = await request(app)
      .post(`/api/v1/admin/orders/${order.number}/cancel`)
      .set('authorization', `Bearer ${customer.accessToken}`);

    expect(res.status).toBe(403);
  });
});

describe('POST /api/v1/admin/orders/status', () => {
  const send = (body: object, user: SignedInUser = admin) =>
    request(app)
      .post('/api/v1/admin/orders/status')
      .set('authorization', `Bearer ${user.accessToken}`)
      .send(body);

  it('moves several orders, each with its own audit record, and reports the rest', async () => {
    const [first, second, done] = await Promise.all([
      createOrder([line], { status: 'paid' }),
      createOrder([line], { status: 'paid' }),
      createOrder([line], { status: 'completed' }),
    ]);

    const res = await send({
      numbers: [first.number, done.number, 'INV-00000000-0000', second.number],
      status: 'processing',
    });

    expect(res.status).toBe(200);
    expect((res.body as { data: { results: unknown[] } }).data.results).toEqual([
      { number: first.number, result: 'changed' },
      { number: done.number, result: 'invalid_transition' },
      { number: 'INV-00000000-0000', result: 'not_found' },
      { number: second.number, result: 'changed' },
    ]);
    const moved = await prisma.order.findMany({
      where: { id: { in: [first.id, second.id, done.id] } },
      select: { id: true, status: true },
    });
    expect(new Map(moved.map((order) => [order.id, order.status]))).toEqual(
      new Map([
        [first.id, 'processing'],
        [second.id, 'processing'],
        [done.id, 'completed'],
      ]),
    );
    const audits = await prisma.auditLog.count({
      where: { entityId: { in: [first.id, second.id] }, action: 'status.update' },
    });
    expect(audits).toBe(2);
  });

  it('rejects a bad body and customers', async () => {
    expect((await send({ numbers: [], status: 'processing' })).status).toBe(400);
    expect((await send({ numbers: ['A', 'A'], status: 'processing' })).status).toBe(400);
    expect((await send({ numbers: ['A'], status: 'shipped' })).status).toBe(400);
    expect((await send({ numbers: ['A'], status: 'processing' }, customer)).status).toBe(403);
  });
});

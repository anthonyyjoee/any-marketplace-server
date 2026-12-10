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
let variant: { id: string; sku: string };
let order: { id: string; number: string };

beforeAll(async () => {
  [admin, customer] = await Promise.all([createSignedInAdmin(), createSignedInUser()]);
  const product = await createPhysicalProduct();
  const first = product.variants[0];
  variant = { id: first?.id ?? '', sku: first?.sku ?? '' };
  order = await createOrder([{ variantId: variant.id, productId: product.id, price: 85_000n }]);
  await prisma.auditLog.createMany({
    data: [
      {
        actorId: admin.id,
        entity: 'product_variant',
        entityId: variant.id,
        action: 'price.update',
        before: { price: 85_000 },
        after: { price: 90_000 },
        createdAt: new Date('2026-12-09T03:00:00Z'),
      },
      {
        actorId: null,
        entity: 'order',
        entityId: order.id,
        action: 'status.update',
        before: { status: 'pending_payment' },
        after: { status: 'paid' },
        createdAt: new Date('2026-12-10T03:00:00Z'),
      },
    ],
  });
});

afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { entityId: { in: [variant.id, order.id] } } });
  await deleteTestOrders();
  await deleteTestCatalog();
  await Promise.all([deleteUser(admin.id), deleteUser(customer.id)]);
});

const get = (query: string, user: SignedInUser | null = admin) => {
  const req = request(app).get(`/api/v1/admin/audit-logs${query}`);
  return user ? req.set('authorization', `Bearer ${user.accessToken}`) : req;
};

type ListBody = { data: { entityId: string }[] };
const entityIdsIn = (res: { body: unknown }) =>
  (res.body as ListBody).data.map(({ entityId }) => entityId);

describe('GET /api/v1/admin/audit-logs', () => {
  it('lists changes with who made them and what they were about', async () => {
    const res = await get(`?actorId=${admin.id}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: [
        {
          id: expect.any(String) as unknown,
          entity: 'product_variant',
          entityId: variant.id,
          label: variant.sku,
          action: 'price.update',
          before: { price: 85_000 },
          after: { price: 90_000 },
          actor: { id: admin.id, name: 'Test Admin' },
          at: '2026-12-09T03:00:00.000Z',
        },
      ],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    });
  });

  it('filters by entity, action and Jakarta day, newest first', async () => {
    const byEntity = await get(`?entity=order&entityId=${order.id}`);
    const byAction = await get(`?action=status.update&entityId=${order.id}`);
    const byDay = await get(`?from=2026-12-10&to=2026-12-10&entityId=${order.id}`);

    expect(byEntity.body).toMatchObject({
      data: [{ label: order.number, actor: null, after: { status: 'paid' } }],
    });
    expect(entityIdsIn(byAction)).toEqual([order.id]);
    expect(entityIdsIn(byDay)).toEqual([order.id]);
    expect(entityIdsIn(await get(`?from=2026-12-11&entityId=${order.id}`))).toEqual([]);
  });

  it('refuses guests, customers and unknown filters', async () => {
    expect((await get('', null)).status).toBe(401);
    expect((await get('', customer)).status).toBe(403);
    expect((await get('?action=delete')).body).toMatchObject({
      error: { code: 'VALIDATION_ERROR' },
    });
    expect((await get(`?entityId=${randomUUID().slice(0, 8)}`)).status).toBe(400);
  });
});

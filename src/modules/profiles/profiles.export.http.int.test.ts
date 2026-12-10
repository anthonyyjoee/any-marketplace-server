import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { prisma } from '@/lib/db';
import type { SignedInUser } from '@test/factories/auth';
import { createSignedInUser, deleteUser } from '@test/factories/auth';
import { createPhysicalProduct, deleteTestCatalog } from '@test/factories/catalog';
import { createOrder, deleteTestOrders } from '@test/factories/orders';

const app = createApp();
let user: SignedInUser;
let orderNumber: string;

beforeAll(async () => {
  user = await createSignedInUser({
    name: 'Siti Rahma',
    locale: 'en',
    consentedAt: '2026-12-04T03:15:00.000Z',
  });
  await prisma.address.create({
    data: {
      userId: user.id,
      recipient: 'Siti Rahma',
      phone: '+6281234567890',
      province: 'DKI JAKARTA',
      city: 'JAKARTA SELATAN',
      district: 'KEBAYORAN BARU',
      postalCode: '12110',
      line: 'Jl. Senopati 10',
      rajaongkirDestinationId: 17544,
      isDefault: true,
    },
  });
  const product = await createPhysicalProduct();
  const order = await createOrder(
    [{ variantId: product.variants[0]?.id ?? '', productId: product.id, price: 85_000n }],
    { userId: user.id },
  );
  await prisma.payment.create({
    data: {
      orderId: order.id,
      provider: 'fake',
      providerRef: `fake-${order.id}`,
      amount: order.total,
      status: 'expired',
    },
  });
  orderNumber = order.number;
});

afterAll(async () => {
  await deleteTestOrders();
  await deleteTestCatalog();
  await deleteUser(user.id);
});

describe('GET /api/v1/me/export', () => {
  it('sends everything held about the user as a JSON attachment', async () => {
    const response = await request(app)
      .get('/api/v1/me/export')
      .auth(user.accessToken, { type: 'bearer' });

    expect(response.status).toBe(200);
    expect(response.headers['content-disposition']).toMatch(
      /^attachment; filename="account-data-\d{4}-\d{2}-\d{2}\.json"$/,
    );
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect((response.body as { data: unknown }).data).toMatchObject({
      profile: { id: user.id, email: user.email, name: 'Siti Rahma', locale: 'en' },
      consent: { acceptedAt: '2026-12-04T03:15:00.000Z' },
      addresses: [{ recipient: 'Siti Rahma', isDefault: true }],
      orders: [
        {
          number: orderNumber,
          contact: { name: 'Budi Santoso', phone: '+6281234567890' },
          items: [{ name: 'Gayo Coffee', quantity: 1 }],
          payments: [{ status: 'expired', amount: 105_000 }],
        },
      ],
    });
  });

  it('returns 401 without a token', async () => {
    const response = await request(app).get('/api/v1/me/export');

    expect(response.status).toBe(401);
    expect((response.body as { error: { code: string } }).error.code).toBe('UNAUTHENTICATED');
  });
});

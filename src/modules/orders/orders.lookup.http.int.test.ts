import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { createPhysicalProduct, deleteTestCatalog } from '@test/factories/catalog';
import { createOrder, deleteTestOrders } from '@test/factories/orders';

import { LOOKUP_LIMIT } from './orders.customer.schemas';

const app = createApp();

afterAll(async () => {
  await deleteTestOrders();
  await deleteTestCatalog();
});

async function guestOrder() {
  const product = await createPhysicalProduct();
  const line = { variantId: product.variants[0]?.id ?? '', productId: product.id, price: 85_000n };
  return createOrder([line]);
}

const lookup = (body: object, query = '') =>
  request(app).post(`/api/v1/orders/lookup${query}`).send(body);

describe('POST /api/v1/orders/lookup', () => {
  it('finds a guest’s order by its number and email, in any case', async () => {
    const order = await guestOrder();

    const res = await lookup(
      { number: order.number, email: order.email.toUpperCase() },
      '?locale=en',
    );

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      data: {
        number: order.number,
        status: 'pending_payment',
        items: [{ name: 'Gayo Coffee' }],
        total: 105_000,
      },
    });
  });

  it('gives the same 404 for a wrong email and a wrong number', async () => {
    const order = await guestOrder();

    const [wrongEmail, wrongNumber] = await Promise.all([
      lookup({ number: order.number, email: 'someone@example.com' }),
      lookup({ number: 'INV-19990101-0001', email: order.email }),
    ]);

    expect(wrongEmail.status).toBe(404);
    expect(wrongNumber.status).toBe(404);
    expect(wrongEmail.body).toEqual(wrongNumber.body);
  });

  it('checks what is sent', async () => {
    expect((await lookup({ number: 'INV-1' })).status).toBe(400);
  });

  it('refuses a client that tries too many', async () => {
    const tries = Array.from({ length: LOOKUP_LIMIT.max }, () =>
      lookup({ number: 'INV-19990101-0001', email: 'someone@example.com' }),
    );
    const statuses = (await Promise.all(tries)).map((res) => res.status);

    const res = await lookup({ number: 'INV-19990101-0001', email: 'someone@example.com' });

    expect(statuses).toContain(429);
    expect(res.status).toBe(429);
    expect(res.body).toMatchObject({ error: { code: 'RATE_LIMITED' } });
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });
});

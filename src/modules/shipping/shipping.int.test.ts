import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';

const app = createApp();
/** The shipping settings from before (a developer's own), put back when the tests end. */
let before: Prisma.JsonValue | undefined;

beforeAll(async () => {
  before = (await prisma.setting.findUnique({ where: { key: 'shipping' } }))?.value;
  await prisma.setting.deleteMany({ where: { key: 'shipping' } });
});

afterAll(async () => {
  await prisma.setting.deleteMany({ where: { key: 'shipping' } });
  if (before !== undefined && before !== null) {
    await prisma.setting.create({ data: { key: 'shipping', value: before } });
  }
});

const jakarta = { id: 17544, province: 'DKI JAKARTA', city: 'JAKARTA SELATAN' };

describe('GET /api/v1/shipping/destinations', () => {
  it('finds destinations by name (the fake provider in tests)', async () => {
    const response = await request(app).get('/api/v1/shipping/destinations').query({ q: 'selong' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: [expect.objectContaining({ id: 17544, subdistrict: 'SELONG', postalCode: '12110' })],
    });
  });

  it('needs at least 3 characters', async () => {
    const response = await request(app).get('/api/v1/shipping/destinations').query({ q: 'se' });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
  });
});

describe('POST /api/v1/shipping/rates', () => {
  it('charges the flat rate until the admin sets an origin', async () => {
    const response = await request(app)
      .post('/api/v1/shipping/rates')
      .send({ destination: jakarta, weightG: 1_200 });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: { source: 'flat', rates: [expect.objectContaining({ courier: 'flat', cost: 35_000 })] },
    });
  });

  it('quotes the couriers the admin chose from the origin', async () => {
    await prisma.setting.create({
      data: {
        key: 'shipping',
        value: {
          origin: { id: 4817, label: 'CIPADUNG', province: 'JAWA BARAT', city: 'BANDUNG' },
          couriers: ['sicepat'],
          flatRates: { sameCity: 8_000, sameProvince: 15_000, elsewhere: 30_000 },
        },
      },
    });

    const response = await request(app)
      .post('/api/v1/shipping/rates')
      .send({ destination: jakarta, weightG: 1_200 });

    expect(response.body).toMatchObject({
      data: {
        source: 'live',
        rates: [{ courier: 'sicepat', service: 'REG', cost: 20_000 }, { service: 'YES' }],
      },
    });
  });

  it('rejects a missing destination and a weight of zero', async () => {
    const response = await request(app).post('/api/v1/shipping/rates').send({ weightG: 0 });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
  });
});

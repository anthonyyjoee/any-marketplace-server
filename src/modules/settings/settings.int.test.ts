import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import { createSignedInAdmin, createSignedInUser, deleteUser } from '@test/factories/auth';
import type { SignedInUser } from '@test/factories/auth';

const app = createApp();
const PATH = '/api/v1/admin/settings/shipping';
let admin: SignedInUser;
let customer: SignedInUser;
/** The shipping settings from before (a developer's own), put back when the tests end. */
let before: Prisma.JsonValue | undefined;

const settings = {
  origin: {
    id: 17544,
    label: 'SELONG, KEBAYORAN BARU, JAKARTA SELATAN, DKI JAKARTA, 12110',
    province: 'DKI JAKARTA',
    city: 'JAKARTA SELATAN',
  },
  couriers: ['jne'],
  flatRates: { sameCity: 9_000, sameProvince: 18_000, elsewhere: 32_000 },
};

beforeAll(async () => {
  [admin, customer] = await Promise.all([createSignedInAdmin(), createSignedInUser()]);
  before = (await prisma.setting.findUnique({ where: { key: 'shipping' } }))?.value;
  await prisma.setting.deleteMany({ where: { key: 'shipping' } });
});

afterAll(async () => {
  await prisma.setting.deleteMany({ where: { key: 'shipping' } });
  if (before !== undefined && before !== null) {
    await prisma.setting.create({ data: { key: 'shipping', value: before } });
  }
  await Promise.all([deleteUser(admin.id), deleteUser(customer.id)]);
});

function asAdmin(test: request.Test): request.Test {
  return test.auth(admin.accessToken, { type: 'bearer' });
}

describe('admin shipping settings', () => {
  it('returns the defaults and the couriers to choose from before anything is saved', async () => {
    const response = await asAdmin(request(app).get(PATH));

    expect(response.status).toBe(200);
    const { data } = response.body as { data: { availableCouriers: unknown[] } };
    expect(data).toMatchObject({ origin: null, couriers: ['jne', 'jnt', 'sicepat'] });
    expect(data.availableCouriers.length).toBeGreaterThan(0);
  });

  it('saves the settings, and returns them after', async () => {
    const saved = await asAdmin(request(app).put(PATH)).send(settings);
    const read = await asAdmin(request(app).get(PATH));

    expect(saved.status).toBe(200);
    expect(read.body).toMatchObject({ data: settings });
  });

  it('rejects a courier the provider cannot quote and a negative flat rate', async () => {
    const response = await asAdmin(request(app).put(PATH)).send({
      ...settings,
      couriers: ['pigeon'],
      flatRates: { ...settings.flatRates, elsewhere: -1 },
    });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
  });

  it('is for admins only', async () => {
    const anonymous = await request(app).get(PATH);
    const asCustomer = await request(app)
      .put(PATH)
      .auth(customer.accessToken, { type: 'bearer' })
      .send(settings);

    expect(anonymous.status).toBe(401);
    expect(asCustomer.status).toBe(403);
  });
});

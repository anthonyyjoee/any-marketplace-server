import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { createSignedInUser, deleteUser } from '@test/factories/auth';
import type { SignedInUser } from '@test/factories/auth';

const app = createApp();
let user: SignedInUser;

beforeAll(async () => {
  user = await createSignedInUser({ name: 'Siti Rahma', locale: 'en' });
});

afterAll(async () => {
  await deleteUser(user.id);
});

type ErrorBody = { error: { code: string; details?: { path: string }[] } };

describe('GET /api/v1/me', () => {
  it('returns the profile created at sign-up', async () => {
    const response = await request(app)
      .get('/api/v1/me')
      .auth(user.accessToken, { type: 'bearer' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: {
        id: user.id,
        email: user.email,
        name: 'Siti Rahma',
        phone: null,
        role: 'customer',
        locale: 'en',
        createdAt: expect.any(String) as string,
      },
    });
  });

  it('returns 401 without a token', async () => {
    const response = await request(app).get('/api/v1/me');

    expect(response.status).toBe(401);
    expect((response.body as ErrorBody).error.code).toBe('UNAUTHENTICATED');
  });
});

describe('PATCH /api/v1/me', () => {
  it('updates name, phone and language', async () => {
    const response = await request(app)
      .patch('/api/v1/me')
      .auth(user.accessToken, { type: 'bearer' })
      .send({ name: '  Siti R.  ', phone: '+6281234567890', locale: 'id' });

    expect(response.status).toBe(200);
    expect((response.body as { data: unknown }).data).toMatchObject({
      name: 'Siti R.',
      phone: '+6281234567890',
      locale: 'id',
    });
  });

  it('rejects a phone number that is not E.164', async () => {
    const response = await request(app)
      .patch('/api/v1/me')
      .auth(user.accessToken, { type: 'bearer' })
      .send({ phone: '0812-3456-7890' });

    expect(response.status).toBe(400);
    expect((response.body as ErrorBody).error.details?.map((issue) => issue.path)).toEqual([
      'body.phone',
    ]);
  });

  it('never lets a customer change their role', async () => {
    const response = await request(app)
      .patch('/api/v1/me')
      .auth(user.accessToken, { type: 'bearer' })
      .send({ role: 'admin' });

    expect(response.status).toBe(400);
    const me = await request(app).get('/api/v1/me').auth(user.accessToken, { type: 'bearer' });
    expect((me.body as { data: { role: string } }).data.role).toBe('customer');
  });

  it('returns 401 without a token', async () => {
    const response = await request(app).patch('/api/v1/me').send({ name: 'Nope' });

    expect(response.status).toBe(401);
  });
});

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import { createSignedInAdmin, createSignedInUser, deleteUser } from '@test/factories/auth';
import type { SignedInUser } from '@test/factories/auth';

const app = createApp();
const PATH = '/api/v1/admin/settings/store';
let admin: SignedInUser;
let customer: SignedInUser;
/** The store settings from before (a developer's own), put back when the tests end. */
let before: Prisma.JsonValue | undefined;

const settings = {
  profile: {
    name: 'Toko Kopi Nusantara',
    email: 'halo@toko.example',
    whatsapp: '+6281111111111',
    address: 'Jl. Braga 1, Bandung',
  },
  social: {
    instagram: 'https://www.instagram.com/tokokopi',
    tiktok: 'https://www.tiktok.com/@tokokopi',
    facebook: null,
    youtube: null,
  },
  emailSender: { name: 'Toko Kopi', replyTo: 'cs@toko.example' },
};

beforeAll(async () => {
  [admin, customer] = await Promise.all([createSignedInAdmin(), createSignedInUser()]);
  before = (await prisma.setting.findUnique({ where: { key: 'store' } }))?.value;
  await prisma.setting.deleteMany({ where: { key: 'store' } });
});

afterAll(async () => {
  await prisma.setting.deleteMany({ where: { key: 'store' } });
  if (before !== undefined && before !== null) {
    await prisma.setting.create({ data: { key: 'store', value: before } });
  }
  await Promise.all([deleteUser(admin.id), deleteUser(customer.id)]);
});

function asAdmin(test: request.Test): request.Test {
  return test.auth(admin.accessToken, { type: 'bearer' });
}

describe('admin store settings', () => {
  it('returns the brand details before anything is saved', async () => {
    const response = await asAdmin(request(app).get(PATH));

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      data: {
        profile: { name: 'Any Marketplace' },
        social: { instagram: null, tiktok: null, facebook: null, youtube: null },
        emailSender: { name: 'Any Marketplace', replyTo: null },
        senderAddress: null,
      },
    });
  });

  it('saves the settings, and returns them after', async () => {
    const saved = await asAdmin(request(app).put(PATH)).send(settings);
    const read = await asAdmin(request(app).get(PATH));

    expect(saved.status).toBe(200);
    expect(read.body).toEqual({ data: { ...settings, senderAddress: null } });
  });

  it('keeps the saved social links when a save leaves them out', async () => {
    await asAdmin(request(app).put(PATH)).send(settings);

    const saved = await asAdmin(request(app).put(PATH)).send({
      profile: settings.profile,
      emailSender: settings.emailSender,
    });

    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ data: { social: settings.social } });
  });

  it('refuses social links that aren’t https addresses', async () => {
    const response = await asAdmin(request(app).put(PATH)).send({
      ...settings,
      social: { ...settings.social, facebook: 'javascript:alert(1)', youtube: 'http://yt.example' },
    });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      error: {
        code: 'VALIDATION_ERROR',
        details: expect.arrayContaining([
          expect.objectContaining({ path: 'body.social.facebook' }),
          expect.objectContaining({ path: 'body.social.youtube' }),
        ]) as unknown,
      },
    });
  });

  it('refuses a sender name that would break the From header, and a bad phone', async () => {
    const response = await asAdmin(request(app).put(PATH)).send({
      profile: { ...settings.profile, whatsapp: '0812' },
      emailSender: { ...settings.emailSender, name: 'Toko <admin@evil.example>' },
    });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      error: {
        code: 'VALIDATION_ERROR',
        details: expect.arrayContaining([
          expect.objectContaining({ path: 'body.profile.whatsapp' }),
          expect.objectContaining({ path: 'body.emailSender.name' }),
        ]) as unknown,
      },
    });
  });

  it('is for admins only', async () => {
    const asCustomer = await request(app)
      .put(PATH)
      .auth(customer.accessToken, { type: 'bearer' })
      .send(settings);

    expect(asCustomer.status).toBe(403);
    expect((await request(app).get(PATH)).status).toBe(401);
  });
});

describe('public store profile', () => {
  it('shows anyone the saved profile and social links, but not the email sender', async () => {
    await asAdmin(request(app).put(PATH)).send(settings);

    const response = await request(app).get('/api/v1/store');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: { ...settings.profile, social: settings.social } });
  });
});

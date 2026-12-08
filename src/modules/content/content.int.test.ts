import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import type { PageContent, Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import { uploadedImageUrl } from '@/modules/uploads/uploads.service';
import { createSignedInAdmin, createSignedInUser, deleteUser } from '@test/factories/auth';
import type { SignedInUser } from '@test/factories/auth';

import type { LandingContent } from './content.schemas';

const app = createApp();
const PUBLIC_PATH = '/api/v1/content/landing';
const ADMIN_PATH = '/api/v1/admin/content/landing';
let admin: SignedInUser;
let customer: SignedInUser;
/** The landing content from before, e.g. the demo seed's, put back when the tests end. */
let before: PageContent[];

beforeAll(async () => {
  [admin, customer] = await Promise.all([createSignedInAdmin(), createSignedInUser()]);
  before = await prisma.pageContent.findMany({ where: { key: 'landing' } });
  await prisma.pageContent.deleteMany({ where: { key: 'landing' } });
});

afterAll(async () => {
  await prisma.pageContent.deleteMany({ where: { key: 'landing' } });
  await prisma.pageContent.createMany({
    data: before.map(({ key, locale, value }) => ({
      key,
      locale,
      value: value as Prisma.InputJsonValue,
    })),
  });
  await Promise.all([deleteUser(admin.id), deleteUser(customer.id)]);
});

type Body<T> = { data: T };

function asAdmin(test: request.Test): request.Test {
  return test.auth(admin.accessToken, { type: 'bearer' });
}

function landing(title: string): LandingContent {
  return {
    hero: {
      title,
      subtitle: 'Dipanggang setiap minggu',
      cta: { label: 'Belanja', href: '/products' },
      image: { url: uploadedImageUrl(randomUUID()), alt: 'Biji kopi' },
    },
    values: [{ title: 'Segar', text: 'Dikirim setelah dipanggang' }],
    featuredProductIds: [randomUUID()],
    testimonials: [{ quote: 'Enak sekali', author: 'Sari', role: '' }],
    faq: [{ question: 'Kirim ke mana?', answer: 'Ke seluruh Indonesia' }],
  };
}

describe('landing page content', () => {
  it('is not found until the admin saves both languages; then the store reads one', async () => {
    const missing = await request(app).get(PUBLIC_PATH);
    const unsaved = await asAdmin(request(app).get(ADMIN_PATH));
    const id = landing('  Kopi segar  ');
    const en = { ...landing('Fresh coffee'), faq: [] };

    const saved = await asAdmin(request(app).put(ADMIN_PATH)).send({ id, en });
    const indonesian = await request(app).get(PUBLIC_PATH);
    const english = await request(app).get(`${PUBLIC_PATH}?locale=en`);
    const editing = await asAdmin(request(app).get(ADMIN_PATH));

    expect(missing.status).toBe(404);
    expect(unsaved.body).toEqual({ data: { id: null, en: null } });
    expect(saved.status).toBe(200);
    expect((indonesian.body as Body<LandingContent>).data).toEqual({
      ...id,
      hero: { ...id.hero, title: 'Kopi segar' },
    });
    expect((english.body as Body<LandingContent>).data).toEqual(en);
    expect(editing.body).toEqual(saved.body);
  });

  it('replaces what was saved before', async () => {
    await asAdmin(request(app).put(ADMIN_PATH)).send({ id: landing('Satu'), en: landing('One') });
    await asAdmin(request(app).put(ADMIN_PATH)).send({ id: landing('Dua'), en: landing('Two') });

    const res = await request(app).get(`${PUBLIC_PATH}?locale=en`);

    expect(res.body).toMatchObject({ data: { hero: { title: 'Two' } } });
    expect(await prisma.pageContent.count({ where: { key: 'landing' } })).toBe(2);
  });

  it('refuses images from elsewhere, links that leave the site unsafely and unknown pages', async () => {
    const outside = landing('Kopi');
    outside.hero.image = { url: 'https://elsewhere.example/uploads/photo', alt: '' };

    const image = await asAdmin(request(app).put(ADMIN_PATH)).send({
      id: landing('A'),
      en: outside,
    });

    expect(image.status).toBe(400);
    expect(image.body).toMatchObject({
      error: { code: 'VALIDATION_ERROR', details: [{ path: 'body.en.hero.image.url' }] },
    });
    for (const href of ['javascript:alert(1)', '//elsewhere.example', '/\\elsewhere.example']) {
      const linked = landing('Kopi');
      linked.hero.cta = { label: 'Klik', href };

      const res = await asAdmin(request(app).put(ADMIN_PATH)).send({
        id: linked,
        en: landing('A'),
      });

      expect(res.status).toBe(400);
    }
    expect((await request(app).get('/api/v1/content/about')).status).toBe(400);
  });

  it('lets only admins read or save it for editing', async () => {
    const anonymous = await request(app).get(ADMIN_PATH);
    const notAdmin = await request(app)
      .put(ADMIN_PATH)
      .auth(customer.accessToken, { type: 'bearer' })
      .send({ id: landing('Kopi'), en: landing('Coffee') });

    expect(anonymous.status).toBe(401);
    expect(notAdmin.status).toBe(403);
  });
});

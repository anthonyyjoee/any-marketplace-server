import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { createCategory, deleteTestCatalog } from '@test/factories/catalog';

import type { PublicCategoryResponse } from './categories.schemas';

const app = createApp();

afterAll(async () => {
  await deleteTestCatalog();
});

type Body = { data: PublicCategoryResponse[] };

describe('GET /api/v1/categories', () => {
  it('lists categories in the requested language without signing in', async () => {
    const category = await createCategory({ nameId: 'Teh', nameEn: 'Tea' });

    const [indonesian, english] = await Promise.all([
      request(app).get('/api/v1/categories'),
      request(app).get('/api/v1/categories?locale=en'),
    ]);

    expect(indonesian.status).toBe(200);
    expect((indonesian.body as Body).data.find(({ id }) => id === category.id)).toEqual({
      id: category.id,
      parentId: null,
      name: 'Teh',
      slug: category.slugId,
      sort: 0,
    });
    expect((english.body as Body).data.find(({ id }) => id === category.id)).toMatchObject({
      name: 'Tea',
      slug: category.slugEn,
    });
  });

  it('returns VALIDATION_ERROR for an unknown language', async () => {
    const response = await request(app).get('/api/v1/categories?locale=fr');

    expect(response.status).toBe(400);
  });
});

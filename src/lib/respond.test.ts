import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { noContent, ok, paginated } from './respond';

const app = express();
app.get('/one', (_req, res) => ok(res, { id: '1' }));
app.post('/one', (_req, res) => ok(res, { id: '2' }, 201));
app.get('/list', (_req, res) =>
  paginated(res, [{ id: '1' }], { page: 1, pageSize: 20, total: 1, totalPages: 1 }),
);
app.delete('/one', (_req, res) => noContent(res));

describe('respond', () => {
  it('wraps a resource in data', async () => {
    const response = await request(app).get('/one');

    expect(response.body).toEqual({ data: { id: '1' } });
  });

  it('uses the given status for created resources', async () => {
    expect((await request(app).post('/one')).status).toBe(201);
  });

  it('adds meta to list pages', async () => {
    const response = await request(app).get('/list');

    expect(response.body).toEqual({
      data: [{ id: '1' }],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    });
  });

  it('sends 204 with no body', async () => {
    const response = await request(app).delete('/one');

    expect(response.status).toBe(204);
    expect(response.text).toBe('');
  });
});

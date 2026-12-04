import express from 'express';
import { pinoHttp } from 'pino-http';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { logger } from '@/lib/logger';

import { AppError } from './app-error';
import { errorHandler, notFoundHandler } from './error-handler';

const app = express();
app.use(pinoHttp({ logger }));
app.use(express.json({ limit: '1kb' }));
app.get('/expected', () => {
  throw new AppError('FORBIDDEN', 403, 'Admins only', { role: 'customer' });
});
app.get('/unexpected', () => {
  throw new Error('database password is hunter2');
});
app.post('/echo', (req, res) => {
  res.json(req.body);
});
app.use(notFoundHandler);
app.use(errorHandler);

describe('errorHandler', () => {
  it('sends the code, message and details of an AppError', async () => {
    const response = await request(app).get('/expected');

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      error: { code: 'FORBIDDEN', message: 'Admins only', details: { role: 'customer' } },
    });
  });

  it('hides the message of an unexpected error behind INTERNAL_ERROR', async () => {
    const response = await request(app).get('/unexpected');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
    });
  });

  it('returns VALIDATION_ERROR when the JSON body is malformed', async () => {
    const response = await request(app)
      .post('/echo')
      .set('content-type', 'application/json')
      .send('{"name":');

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
  });

  it('returns PAYLOAD_TOO_LARGE when the body exceeds the limit', async () => {
    const response = await request(app)
      .post('/echo')
      .send({ text: 'x'.repeat(2048) });

    expect(response.status).toBe(413);
    expect(response.body).toMatchObject({ error: { code: 'PAYLOAD_TOO_LARGE' } });
  });
});

describe('notFoundHandler', () => {
  it('returns NOT_FOUND for an unknown route', async () => {
    const response = await request(app).get('/nope');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Route GET /nope not found' },
    });
  });
});

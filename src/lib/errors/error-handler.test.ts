import express from 'express';
import { pinoHttp } from 'pino-http';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from '@/lib/logger';

import { reportError } from '../monitoring';
import { AppError } from './app-error';
import { errorHandler, notFoundHandler } from './error-handler';

vi.mock('../monitoring', () => ({ reportError: vi.fn() }));

const app = express();
app.use(pinoHttp({ logger }));
app.use(express.json({ limit: '1kb' }));
app.get('/expected', () => {
  throw new AppError('FORBIDDEN', 403, 'Admins only', { role: 'customer' });
});
app.get('/unexpected', () => {
  throw new Error('database password is hunter2');
});
app.get('/orders/:number', () => {
  throw new AppError('PAYMENT_PROVIDER_ERROR', 502, 'Xendit is down');
});
app.post('/echo', (req, res) => {
  res.json(req.body);
});
app.use(notFoundHandler);
app.use(errorHandler);

beforeEach(() => {
  vi.mocked(reportError).mockClear();
});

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

  it('reports server errors with the route pattern, and not what the client got wrong', async () => {
    await request(app).get('/unexpected');
    await request(app).get('/orders/INV-1');
    await request(app).get('/expected');

    expect(reportError).toHaveBeenCalledTimes(2);
    expect(vi.mocked(reportError).mock.calls[0]?.[1]).toMatchObject({
      method: 'GET',
      route: '/unexpected',
    });
    expect(vi.mocked(reportError).mock.calls[1]?.[1]).toMatchObject({ route: '/orders/:number' });
  });
});

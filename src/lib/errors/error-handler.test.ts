import express from 'express';
import { pinoHttp } from 'pino-http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { logger } from '@/lib/logger';
import { serve } from '@test/helpers/serve';
import type { ServedApp } from '@test/helpers/serve';

import { AppError } from './app-error';
import { errorHandler, notFoundHandler } from './error-handler';

let served: ServedApp;

beforeAll(async () => {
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
  served = await serve(app);
});

afterAll(() => served.close());

async function call(path: string, init?: RequestInit): Promise<{ status: number; body: unknown }> {
  const response = await fetch(`${served.baseUrl}${path}`, init);
  return { status: response.status, body: await response.json() };
}

function postJson(body: string): RequestInit {
  return { method: 'POST', headers: { 'content-type': 'application/json' }, body };
}

describe('errorHandler', () => {
  it('sends the code, message and details of an AppError', async () => {
    const result = await call('/expected');

    expect(result).toEqual({
      status: 403,
      body: { error: { code: 'FORBIDDEN', message: 'Admins only', details: { role: 'customer' } } },
    });
  });

  it('hides the message of an unexpected error behind INTERNAL_ERROR', async () => {
    const result = await call('/unexpected');

    expect(result).toEqual({
      status: 500,
      body: { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' } },
    });
  });

  it('returns VALIDATION_ERROR when the JSON body is malformed', async () => {
    const result = await call('/echo', postJson('{"name":'));

    expect(result.status).toBe(400);
    expect(result.body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
  });

  it('returns PAYLOAD_TOO_LARGE when the body exceeds the limit', async () => {
    const result = await call('/echo', postJson(JSON.stringify({ text: 'x'.repeat(2048) })));

    expect(result.status).toBe(413);
    expect(result.body).toMatchObject({ error: { code: 'PAYLOAD_TOO_LARGE' } });
  });
});

describe('notFoundHandler', () => {
  it('returns NOT_FOUND for an unknown route', async () => {
    const result = await call('/nope');

    expect(result).toEqual({
      status: 404,
      body: { error: { code: 'NOT_FOUND', message: 'Route GET /nope not found' } },
    });
  });
});

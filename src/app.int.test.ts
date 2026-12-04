import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createApp } from './app';

const app = createApp();

describe('GET /health', () => {
  it('returns ok with a request id', async () => {
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: { status: 'ok' } });
    expect(response.headers['x-request-id']).toEqual(expect.any(String));
  });
});

describe('unknown routes', () => {
  it('returns NOT_FOUND in the error shape of the API contract', async () => {
    const response = await request(app).post('/api/v1/does-not-exist').send({});

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Route POST /api/v1/does-not-exist not found' },
    });
  });
});

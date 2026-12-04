import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { serve } from '@test/helpers/serve';
import type { ServedApp } from '@test/helpers/serve';

import { createApp } from './app';

let served: ServedApp;

beforeAll(async () => {
  served = await serve(createApp());
});

afterAll(() => served.close());

function get(path: string, headers?: Record<string, string>): Promise<Response> {
  return fetch(`${served.baseUrl}${path}`, { headers });
}

describe('createApp', () => {
  it('returns ok on the health check', async () => {
    const response = await get('/health');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { status: 'ok' } });
  });

  it('returns a request id header on every response', async () => {
    const response = await get('/health', { 'x-request-id': 'trace-12345678' });

    expect(response.headers.get('x-request-id')).toBe('trace-12345678');
  });

  it('allows the configured client origin with credentials', async () => {
    const response = await get('/health', { origin: 'http://localhost:3000' });

    expect(response.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
    expect(response.headers.get('access-control-allow-credentials')).toBe('true');
  });

  it('does not allow other origins', async () => {
    const response = await get('/health', { origin: 'https://evil.example' });

    expect(response.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('answers unknown routes with the NOT_FOUND error shape', async () => {
    const response = await get('/nope');

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
  });
});

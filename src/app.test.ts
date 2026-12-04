import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createApp } from './app';

const app = createApp();

describe('createApp', () => {
  it('reuses a safe incoming request id', async () => {
    const response = await request(app).get('/health').set('x-request-id', 'trace-12345678');

    expect(response.headers['x-request-id']).toBe('trace-12345678');
  });

  it('allows the configured client origin with credentials', async () => {
    const response = await request(app).get('/health').set('origin', 'http://localhost:3000');

    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(response.headers['access-control-allow-credentials']).toBe('true');
  });

  it('does not allow other origins', async () => {
    const response = await request(app).get('/health').set('origin', 'https://evil.example');

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('sets security headers', async () => {
    const response = await request(app).get('/health');

    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });
});

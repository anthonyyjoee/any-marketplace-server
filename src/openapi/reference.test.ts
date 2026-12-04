import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createApp } from '@/app';

import { SCALAR_CDN } from './reference';

const app = createApp();

describe('api reference', () => {
  it('serves the committed openapi.json', async () => {
    const response = await request(app).get('/openapi.json');

    expect(response.status).toBe(200);
    expect((response.body as { openapi: string }).openapi).toBe('3.1.0');
  });

  it('renders the Scalar page from the pinned CDN', async () => {
    const response = await request(app).get('/docs');

    expect(response.status).toBe(200);
    expect(response.type).toBe('text/html');
    expect(response.text).toContain(`src="${SCALAR_CDN}"`);
    expect(response.text).toContain('"url": "/openapi.json"');
  });

  it('allows only scripts carrying this response nonce', async () => {
    const response = await request(app).get('/docs');
    const nonce = /nonce="([^"]+)"/.exec(response.text)?.[1];
    const csp = response.headers['content-security-policy'];

    expect(nonce).toBeDefined();
    expect(csp).toContain(`script-src 'nonce-${nonce}'`);
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  });

  it('uses a new nonce for every response', async () => {
    const first = await request(app).get('/docs');
    const second = await request(app).get('/docs');

    expect(first.headers['content-security-policy']).not.toBe(
      second.headers['content-security-policy'],
    );
  });
});

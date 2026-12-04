import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from './app';

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

describe('createApp', () => {
  it('returns ok on the health check', async () => {
    const response = await fetch(`${baseUrl}/health`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { status: 'ok' } });
  });

  it('returns a request id header on every response', async () => {
    const response = await fetch(`${baseUrl}/health`, {
      headers: { 'x-request-id': 'trace-12345678' },
    });

    expect(response.headers.get('x-request-id')).toBe('trace-12345678');
  });

  it('allows the configured client origin with credentials', async () => {
    const response = await fetch(`${baseUrl}/health`, {
      headers: { origin: 'http://localhost:3000' },
    });

    expect(response.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
    expect(response.headers.get('access-control-allow-credentials')).toBe('true');
  });

  it('does not allow other origins', async () => {
    const response = await fetch(`${baseUrl}/health`, {
      headers: { origin: 'https://evil.example' },
    });

    expect(response.headers.get('access-control-allow-origin')).toBeNull();
  });
});

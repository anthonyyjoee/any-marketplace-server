import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { CHECKOUT_LIMIT } from '@/modules/checkout/checkout.schemas';
import { DESTINATIONS_LIMIT, RATES_LIMIT } from '@/modules/shipping/shipping.schemas';
import { WEBHOOK_LIMIT } from '@/modules/webhooks/webhooks.schemas';

import { createApp } from './app';

const app = createApp();

type Send = (ip: string) => request.Test;

/** Sends `max` requests from one address, then one more; only that one is turned away. */
async function expectLimit(send: Send, max: number, ip: string) {
  for (let i = 0; i < max; i += 1) {
    expect((await send(ip)).status).not.toBe(429);
  }
  const limited = await send(ip);
  expect(limited.status).toBe(429);
  expect((limited.body as { error: { code: string } }).error.code).toBe('RATE_LIMITED');
  expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
  // Another address still gets through.
  expect((await send(`${ip}9`)).status).not.toBe(429);
}

// Render's proxy appends the client's address; the app trusts that one hop.
const from = (test: request.Test, ip: string) => test.set('x-forwarded-for', ip);

describe('rate limits', () => {
  it('limits checkout attempts, before checking where they come from', async () => {
    await expectLimit(
      (ip) => from(request(app).post('/api/v1/checkout?locale=id').send({}), ip),
      CHECKOUT_LIMIT.max,
      '203.0.113.1',
    );
  });

  it('limits destination searches and rate quotes separately', async () => {
    await expectLimit(
      (ip) => from(request(app).get('/api/v1/shipping/destinations'), ip),
      DESTINATIONS_LIMIT.max,
      '203.0.113.2',
    );
    await expectLimit(
      (ip) => from(request(app).post('/api/v1/shipping/rates').send({}), ip),
      RATES_LIMIT.max,
      '203.0.113.2',
    );
  });

  it('limits webhook calls from one address', async () => {
    await expectLimit(
      (ip) => from(request(app).post('/api/v1/webhooks/xendit').send({}), ip),
      WEBHOOK_LIMIT.max,
      '203.0.113.3',
    );
  });
});

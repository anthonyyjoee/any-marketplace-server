import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { prisma } from '@/lib/db';
import { setPayments } from '@/providers/payment/payment';
import { createXenditPayment } from '@/providers/payment/xendit/xendit.payment';

const app = createApp();
const PATH = '/api/v1/webhooks/xendit';
const TOKEN = 'test-callback-token';
const ids: string[] = [];

beforeEach(() => {
  setPayments(createXenditPayment({ secretKey: 'xnd_development_test', callbackToken: TOKEN }));
});

afterEach(() => {
  setPayments(undefined);
});

afterAll(async () => {
  await prisma.webhookEvent.deleteMany({
    where: { provider: 'xendit', eventId: { in: ids.map((id) => `invoice:${id}:PAID`) } },
  });
});

/** A paid-invoice callback for an invoice no order has. */
function paidCallback() {
  const id = `test-${randomUUID()}`;
  ids.push(id);
  return {
    id,
    external_id: 'INV-20261210-9999',
    status: 'PAID',
    amount: 70000,
    payment_method: 'QR_CODE',
    payment_channel: 'QRIS',
    paid_at: '2026-12-10T03:00:00.000Z',
  };
}

describe('POST /api/v1/webhooks/xendit', () => {
  it('records the event once however often it is delivered', async () => {
    const body = paidCallback();
    const send = () => request(app).post(PATH).set('x-callback-token', TOKEN).send(body);

    const first = await send();
    const repeats = await Promise.all([send(), send(), send()]);

    expect(first.status).toBe(200);
    expect(first.body).toEqual({ data: { received: true, duplicate: false } });
    expect(repeats.map((res) => res.body as unknown)).toEqual(
      Array.from({ length: 3 }, () => ({ data: { received: true, duplicate: true } })),
    );
    const events = await prisma.webhookEvent.findMany({
      where: { provider: 'xendit', eventId: `invoice:${body.id}:PAID` },
    });
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe('invoice.paid');
    expect(events[0]?.processedAt).not.toBeNull();
  });

  it('handles simultaneous first deliveries once', async () => {
    const body = paidCallback();

    const responses = await Promise.all(
      Array.from({ length: 4 }, () =>
        request(app).post(PATH).set('x-callback-token', TOKEN).send(body),
      ),
    );

    const duplicates = responses.map((res) => (res.body as { data: { duplicate: boolean } }).data);
    expect(duplicates.filter((data) => !data.duplicate)).toHaveLength(1);
  });

  it('refuses a callback without the right token and records nothing', async () => {
    const body = paidCallback();

    const wrong = await request(app).post(PATH).set('x-callback-token', 'nope').send(body);
    const missing = await request(app).post(PATH).send(body);

    expect(wrong.status).toBe(401);
    expect(missing.status).toBe(401);
    expect(wrong.body).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
    const count = await prisma.webhookEvent.count({
      where: { eventId: `invoice:${body.id}:PAID` },
    });
    expect(count).toBe(0);
  });

  it('refuses a body that is not an invoice callback', async () => {
    const res = await request(app).post(PATH).set('x-callback-token', TOKEN).send({ id: 'x' });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
  });
});

import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { errorHandler, notFoundHandler } from '@/lib/errors/error-handler';
import type { PaymentUpdate } from '@/modules/orders/orders.payment.service';
import { createFakePayment } from '@/providers/payment/fake/fake.payment';
import type { FakePayment } from '@/providers/payment/fake/fake.payment';
import { setPayments } from '@/providers/payment/payment';
import { createXenditPayment } from '@/providers/payment/xendit/xendit.payment';

import { fakePaymentsRouter } from './fake-payments.routes';

const mocks = vi.hoisted(() => ({ apply: vi.fn() }));

vi.mock('@/lib/db', () => ({
  prisma: { $transaction: (run: (tx: object) => unknown) => run({}) },
}));
vi.mock('@/modules/orders/orders.payment.service', () => ({ applyPaymentUpdate: mocks.apply }));

const RETURN_URL = 'http://localhost:3000/id/checkout/complete?order=INV-20261210-0001&token=t';

const app = express();
app.use('/dev/fake-payments', fakePaymentsRouter);
app.use(notFoundHandler);
app.use(errorHandler);

let payments: FakePayment;

/** The update the page last applied to an order. */
function lastUpdate(): PaymentUpdate {
  return (mocks.apply.mock.lastCall as [unknown, PaymentUpdate])[1];
}

async function createPayment(): Promise<string> {
  const created = await payments.createPayment({
    orderNumber: 'INV-20261210-0001',
    amount: 170_000n,
    description: 'Order',
    customer: { name: 'Budi', email: 'b@example.com', phone: '+628123' },
    items: [{ name: 'Kopi', quantity: 1, price: 150_000n }],
    shippingCost: 20_000n,
    expiresInSeconds: 1800,
    returnUrl: RETURN_URL,
    locale: 'id',
  });
  return created.providerRef;
}

beforeEach(() => {
  payments = createFakePayment();
  setPayments(payments);
  mocks.apply.mockResolvedValue('paid');
});

afterEach(() => {
  setPayments(undefined);
  vi.clearAllMocks();
});

describe('the fake payment page', () => {
  it('shows the order and amount, allowing only its own forms and the store', async () => {
    const ref = await createPayment();

    const res = await request(app).get(`/dev/fake-payments/${ref}`);

    expect(res.status).toBe(200);
    expect(res.type).toBe('text/html');
    expect(res.text).toContain('INV-20261210-0001');
    expect(res.text).toContain('Rp');
    expect(res.text).toContain('170.000');
    expect(res.text).toContain(`action="${ref}/settle"`);
    expect(res.headers['content-security-policy']).toContain(
      "form-action 'self' http://localhost:3000",
    );
  });

  it('pays the payment as a callback would, then sends the customer back once', async () => {
    const ref = await createPayment();
    const settle = () =>
      request(app).post(`/dev/fake-payments/${ref}/settle`).type('form').send({ outcome: 'paid' });

    const first = await settle();
    const again = await settle();

    expect(first.status).toBe(303);
    expect(first.headers.location).toBe(RETURN_URL);
    expect(again.headers.location).toBe(RETURN_URL);
    expect(mocks.apply).toHaveBeenCalledTimes(1);
    expect(lastUpdate()).toEqual({ provider: 'fake', state: expect.anything() as unknown });
    expect(lastUpdate().state).toMatchObject({
      providerRef: ref,
      status: 'paid',
      amount: 170_000n,
    });
    const page = await request(app).get(`/dev/fake-payments/${ref}`);
    expect(page.text).toContain('already paid');
  });

  it('lets a payment expire', async () => {
    const ref = await createPayment();

    await request(app)
      .post(`/dev/fake-payments/${ref}/settle`)
      .type('form')
      .send({ outcome: 'expired' });

    expect(lastUpdate().state.status).toBe('expired');
  });

  it('refuses unknown payments, bad refs and outcomes', async () => {
    const ref = await createPayment();
    const unknown = 'fake-00000000-0000-4000-8000-000000000000';

    const missing = await request(app).get(`/dev/fake-payments/${unknown}`);
    const badRef = await request(app).get('/dev/fake-payments/inv-1');
    const badOutcome = await request(app)
      .post(`/dev/fake-payments/${ref}/settle`)
      .type('form')
      .send({ outcome: 'refunded' });

    expect(missing.status).toBe(404);
    expect(badRef.status).toBe(400);
    expect(badOutcome.status).toBe(400);
    expect(mocks.apply).not.toHaveBeenCalled();
  });

  it('is not there while another provider takes payments', async () => {
    const ref = await createPayment();
    setPayments(createXenditPayment({ secretKey: 'xnd_development_test', callbackToken: 't' }));

    const res = await request(app).get(`/dev/fake-payments/${ref}`);

    expect(res.status).toBe(404);
  });
});

import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '@/app';
import { setJobQueue } from '@/jobs/queue';
import { prisma } from '@/lib/db';
import { placeOrder } from '@/modules/checkout/checkout.service';
import { applyPaymentUpdate } from '@/modules/orders/orders.payment.service';
import { recordPayment } from '@/modules/orders/orders.service';
import { setEmail } from '@/providers/email/email';
import { createFakeEmail } from '@/providers/email/fake/fake.email';
import type { FakeEmail } from '@/providers/email/fake/fake.email';
import { setStorage } from '@/providers/storage/storage';
import { createDigitalProduct, deleteTestCatalog } from '@test/factories/catalog';
import { deleteTestOrders, TEST_EMAIL_DOMAIN } from '@test/factories/orders';
import { createAuthUser, deleteAuthUser } from '@test/factories/users';
import { createFakeStorage } from '@test/fakes/storage';

import type { QueuedEmail } from './emails.schemas';
import { sendQueuedEmail } from './emails.service';

const app = createApp();
let queued: QueuedEmail[];
let email: FakeEmail;
let adminId: string;

beforeEach(async () => {
  queued = [];
  setJobQueue({
    send: vi.fn((_name: string, data: object) => {
      queued.push(data as QueuedEmail);
      return Promise.resolve('job');
    }),
  } as never);
  email = createFakeEmail();
  setEmail(email);
  setStorage(createFakeStorage());
  adminId = await createAuthUser();
  await prisma.profile.update({ where: { id: adminId }, data: { role: 'admin', locale: 'en' } });
});

afterEach(async () => {
  setJobQueue(undefined);
  setEmail(undefined);
  setStorage(undefined);
  await deleteAuthUser(adminId);
});

afterAll(async () => {
  await deleteTestOrders();
  await prisma.cart.deleteMany({ where: { guestTokenHash: { startsWith: 'email-test-' } } });
  await deleteTestCatalog();
});

/** A guest's order for an e-book with one file, paid through the fake provider. */
async function paidEbookOrder() {
  const product = await createDigitalProduct();
  await prisma.digitalAsset.create({
    data: {
      productId: product.id,
      storageKey: `digital/${randomUUID()}.pdf`,
      filename: 'Resep.pdf',
      sizeBytes: 1024n,
    },
  });
  const guestTokenHash = `email-test-${randomUUID()}`;
  await prisma.cart.create({
    data: {
      guestTokenHash,
      items: { create: { variantId: product.variants[0]?.id ?? '', quantity: 1 } },
    },
  });
  const order = await placeOrder({
    owner: { guestTokenHash },
    userId: null,
    idempotencyKey: null,
    locale: 'en',
    contact: { email: `email${TEST_EMAIL_DOMAIN}`, name: 'Budi', phone: '+6281234567890' },
    shipping: null,
  });
  const providerRef = `fake-${randomUUID()}`;
  await recordPayment({
    orderId: order.id,
    provider: 'fake',
    providerRef,
    amount: order.total,
    checkoutUrl: 'http://localhost:3000/en/checkout/return',
    expiresAt: order.reservedUntil,
  });
  await prisma.$transaction((tx) =>
    applyPaymentUpdate(tx, {
      provider: 'fake',
      state: {
        providerRef,
        orderNumber: order.number,
        status: 'paid',
        amount: order.total,
        method: 'QRIS',
        paidAt: new Date(),
      },
    }),
  );
  return order;
}

describe('order emails', () => {
  it('queues the paid, admin and digital emails with the payment, and sends them', async () => {
    const order = await paidEbookOrder();

    expect(queued).toEqual([
      { template: 'order.paid', orderId: order.id },
      { template: 'admin.new-order', orderId: order.id },
      { template: 'order.digital', orderId: order.id },
    ]);
    for (const [index, job] of queued.entries()) await sendQueuedEmail(job, `job-${index}`);

    // Other admins of the local database get theirs too, in their language.
    const bySubject = (start: string) => email.sent.find((sent) => sent.subject.startsWith(start));
    expect(bySubject('Payment received')?.to).toEqual([`email${TEST_EMAIL_DOMAIN}`]);
    expect(bySubject(`New order ${order.number}`)?.to).toContain(`${adminId}@users.test`);
    expect(bySubject('Your digital products')?.subject).toBe(
      `Your digital products from order ${order.number}`,
    );
  });

  it('gives a download link that works', async () => {
    const order = await paidEbookOrder();
    const job = queued.find((item) => item.template === 'order.digital');
    if (!job) throw new Error('no digital email queued');

    await sendQueuedEmail(job, 'job-digital');

    const link = /http:\/\/localhost:\d+(\/api\/v1\/downloads\/[\w.-]+)/.exec(
      email.sent[0]?.text ?? '',
    );
    expect(link).not.toBeNull();
    const res = await request(app).get(link?.[1] ?? '');
    expect(res.status).toBe(302);
    expect(order.number).toMatch(/^INV-/);
  });
});

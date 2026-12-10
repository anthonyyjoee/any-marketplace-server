import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setEmail } from '@/providers/email/email';
import { createFakeEmail } from '@/providers/email/fake/fake.email';
import type { FakeEmail } from '@/providers/email/fake/fake.email';
import { buildOrderSummary } from '@test/factories/order-summary';
import { STORE_PROFILE } from '@test/factories/store';

import { queueOrderEmail, sendQueuedEmail } from './emails.service';

const queue = vi.hoisted(() => ({ enqueue: vi.fn() }));
const summary = vi.hoisted(() => ({ getOrderSummary: vi.fn() }));
const profiles = vi.hoisted(() => ({ getAdminContacts: vi.fn() }));
const settings = vi.hoisted(() => ({ getStoreSettings: vi.fn() }));

vi.mock('@/jobs/queue', () => queue);
vi.mock('@/modules/orders/orders.summary', () => summary);
vi.mock('@/modules/profiles/profiles.service', () => profiles);
vi.mock('@/modules/settings/settings.service', () => settings);

const ORDER_ID = '0b6f7a52-6a6e-4f39-9b1f-0b2f8c1d2e3f';
let fake: FakeEmail;

beforeEach(() => {
  vi.resetAllMocks();
  fake = createFakeEmail();
  setEmail(fake);
  summary.getOrderSummary.mockResolvedValue(buildOrderSummary());
  settings.getStoreSettings.mockResolvedValue({
    profile: STORE_PROFILE,
    emailSender: { name: 'Toko Kopi', replyTo: null },
  });
});

afterEach(() => {
  setEmail(undefined);
});

describe('queueOrderEmail', () => {
  it('queues which email about which order, in the given transaction', async () => {
    const tx = { tx: true } as never;

    await queueOrderEmail('order.paid', ORDER_ID, tx);

    expect(queue.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'emails.send' }),
      { template: 'order.paid', orderId: ORDER_ID },
      { tx },
    );
  });
});

describe('sendQueuedEmail', () => {
  it('writes the email from the order and sends it once per job, from the store', async () => {
    await sendQueuedEmail({ template: 'order.paid', orderId: ORDER_ID }, 'job-1');
    await sendQueuedEmail({ template: 'order.paid', orderId: ORDER_ID }, 'job-1');

    expect(fake.sent).toHaveLength(1);
    expect(fake.sent[0]).toMatchObject({
      to: ['budi@example.com'],
      replyTo: 'halo@toko.example',
      fromName: 'Toko Kopi',
      idempotencyKey: 'email-job-1-customer',
    });
    expect(fake.sent[0]?.text).toContain('Toko Kopi Nusantara');
  });

  it('sends replies where the sender settings say', async () => {
    settings.getStoreSettings.mockResolvedValue({
      profile: STORE_PROFILE,
      emailSender: { name: 'Toko Kopi', replyTo: 'cs@toko.example' },
    });

    await sendQueuedEmail({ template: 'order.paid', orderId: ORDER_ID }, 'job-5');

    expect(fake.sent[0]?.replyTo).toBe('cs@toko.example');
  });

  it('sends one email per admin language under its own key', async () => {
    profiles.getAdminContacts.mockResolvedValue([
      { email: 'a@toko.example', locale: 'id' },
      { email: 'b@toko.example', locale: 'en' },
    ]);

    await sendQueuedEmail({ template: 'admin.new-order', orderId: ORDER_ID }, 'job-2');

    expect(fake.sent.map((email) => email.idempotencyKey)).toEqual([
      'email-job-2-admins-id',
      'email-job-2-admins-en',
    ]);
  });

  it('sends nothing for an order that is gone or an email that no longer applies', async () => {
    summary.getOrderSummary.mockResolvedValueOnce(null);
    await sendQueuedEmail({ template: 'order.paid', orderId: ORDER_ID }, 'job-3');
    await sendQueuedEmail({ template: 'order.received', orderId: ORDER_ID }, 'job-4');

    expect(fake.sent).toEqual([]);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { buildOrderSummary } from '@test/factories/order-summary';
import { STORE_PROFILE as store } from '@test/factories/store';

import { ORDER_EMAIL_BUILDERS } from './emails.orders';
import type { OutgoingEmail } from './emails.orders';

const downloads = vi.hoisted(() => ({ getDeliveries: vi.fn() }));
const profiles = vi.hoisted(() => ({ getAdminContacts: vi.fn() }));
const keys = vi.hoisted(() => ({ getLowKeyStock: vi.fn() }));

vi.mock('@/modules/downloads/downloads.delivery', () => downloads);
vi.mock('@/modules/profiles/profiles.service', () => profiles);
vi.mock('@/modules/downloads/downloads.keys.service', () => keys);

beforeEach(() => {
  vi.resetAllMocks();
});

const only = async (built: OutgoingEmail[] | Promise<OutgoingEmail[]>) => {
  const emails = await built;
  expect(emails).toHaveLength(1);
  return emails[0]?.message ?? { to: [], subject: '', html: '', text: '' };
};

describe('order.received', () => {
  const pending = buildOrderSummary({ status: 'pending_payment', paidAt: null });

  it('asks the customer to pay before the invoice expires, in their language', async () => {
    const email = await only(ORDER_EMAIL_BUILDERS['order.received'](pending, store));

    expect(email.to).toEqual(['budi@example.com']);
    expect(email.subject).toBe('Selesaikan pembayaran pesanan INV-20261210-0001');
    expect(email.text).toContain('10 Desember 2026 pukul 10.30 WIB');
    expect(email.html).toContain('href="https://checkout-staging.xendit.co/web/inv-1"');
    expect(email.text).toContain('Kopi Gayo (250 g) × 2: Rp 110.000');
    expect(email.text).toContain('Total: Rp 280.000');
  });

  it('speaks English to an English customer', async () => {
    const email = await only(
      ORDER_EMAIL_BUILDERS['order.received']({ ...pending, locale: 'en' }, store),
    );

    expect(email.subject).toBe('Complete the payment for order INV-20261210-0001');
    expect(email.text).toContain('10 December 2026 at 10:30 WIB');
    expect(email.text).toContain('Gayo Coffee (250 g) × 2');
  });

  it('is not sent once the order is no longer waiting for payment', () => {
    expect(ORDER_EMAIL_BUILDERS['order.received'](buildOrderSummary(), store)).toEqual([]);
  });
});

describe('order.paid', () => {
  it('confirms the payment with the items, address, invoice and a link to the order', async () => {
    const email = await only(ORDER_EMAIL_BUILDERS['order.paid'](buildOrderSummary(), store));

    expect(email.attachments?.map((file) => file.filename)).toEqual(['INV-20261210-0001.pdf']);
    expect(email.attachments?.[0]?.content.subarray(0, 5).toString()).toBe('%PDF-');
    expect(email.text).toContain('Invoice pesanan ini terlampir.');

    expect(email.subject).toBe('Pembayaran pesanan INV-20261210-0001 diterima');
    expect(email.text).toContain('(QRIS)');
    expect(email.text).toContain('akan mengabari saat paket dikirim');
    expect(email.text).toContain('email terpisah');
    expect(email.text).toContain('Jl. Senopati 10');
    expect(email.text).toContain('SELONG, KEBAYORAN BARU');
    expect(email.html).toContain('http://localhost:3000/id/orders/lookup?number=INV-20261210-0001');
  });

  it('links a signed-in customer to their account’s order page', async () => {
    const email = await only(
      ORDER_EMAIL_BUILDERS['order.paid'](buildOrderSummary({ userId: 'user-1' }), store),
    );

    expect(email.html).toContain('http://localhost:3000/id/account/orders/INV-20261210-0001');
  });

  it('escapes what customers typed', async () => {
    const email = await only(
      ORDER_EMAIL_BUILDERS['order.paid'](buildOrderSummary({ name: '<script>x</script>' }), store),
    );

    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain('&lt;script&gt;');
  });

  it('is not sent for an order that was cancelled', async () => {
    expect(
      await ORDER_EMAIL_BUILDERS['order.paid'](buildOrderSummary({ status: 'cancelled' }), store),
    ).toEqual([]);
  });
});

describe('order.shipped', () => {
  it('gives the courier and tracking number', async () => {
    const email = await only(
      ORDER_EMAIL_BUILDERS['order.shipped'](
        buildOrderSummary({ status: 'shipped', trackingNo: 'JNE123', locale: 'en' }),
        store,
      ),
    );

    expect(email.subject).toBe('Order INV-20261210-0001 has shipped');
    expect(email.text).toContain('JNE REG');
    expect(email.text).toContain('JNE123');
  });

  it('names the flat rate instead of its courier code', async () => {
    const email = await only(
      ORDER_EMAIL_BUILDERS['order.shipped'](
        buildOrderSummary({
          status: 'shipped',
          trackingNo: 'JNE123',
          courier: 'flat',
          courierService: 'FLAT',
        }),
        store,
      ),
    );

    expect(email.text).toContain('Tarif flat');
    expect(email.text).not.toContain('FLAT');
  });

  it('is not sent without a tracking number', () => {
    expect(
      ORDER_EMAIL_BUILDERS['order.shipped'](buildOrderSummary({ status: 'shipped' }), store),
    ).toEqual([]);
  });
});

describe('order.digital', () => {
  it('lists the download links and license keys, and keys still owed', async () => {
    downloads.getDeliveries.mockResolvedValue([
      {
        orderItemId: 'item-2',
        files: [{ filename: 'Resep.pdf', url: 'http://localhost:4000/api/v1/downloads/t' }],
        keys: ['AAAA-BBBB'],
        missingKeys: 1,
      },
    ]);

    const email = await only(ORDER_EMAIL_BUILDERS['order.digital'](buildOrderSummary(), store));

    expect(email.subject).toBe('Produk digital pesanan INV-20261210-0001');
    expect(email.html).toContain('href="http://localhost:4000/api/v1/downloads/t"');
    expect(email.text).toContain('Resep.pdf: http://localhost:4000/api/v1/downloads/t');
    expect(email.text).toContain('AAAA-BBBB');
    expect(email.text).toContain('1 kunci lisensi lagi');
    expect(email.text).toContain('hingga 5 kali');
  });

  it('is not sent for an order without digital items', async () => {
    downloads.getDeliveries.mockResolvedValue([]);

    expect(await ORDER_EMAIL_BUILDERS['order.digital'](buildOrderSummary(), store)).toEqual([]);
  });
});

describe('admin.new-order', () => {
  it('tells every admin, each group in its language', async () => {
    profiles.getAdminContacts.mockResolvedValue([
      { email: 'a@toko.example', locale: 'id' },
      { email: 'b@toko.example', locale: 'id' },
      { email: 'c@toko.example', locale: 'en' },
    ]);

    const emails = await ORDER_EMAIL_BUILDERS['admin.new-order'](buildOrderSummary(), store);

    expect(emails.map((email) => [email.key, email.message.to])).toEqual([
      ['admins-id', ['a@toko.example', 'b@toko.example']],
      ['admins-en', ['c@toko.example']],
    ]);
    expect(emails[0]?.message.subject).toBe('Pesanan baru INV-20261210-0001: Rp 280.000');
    expect(emails[0]?.message.html).toContain(
      'http://localhost:3000/admin/orders/INV-20261210-0001',
    );
  });

  it('sends nothing when there is no admin', async () => {
    profiles.getAdminContacts.mockResolvedValue([]);

    expect(await ORDER_EMAIL_BUILDERS['admin.new-order'](buildOrderSummary(), store)).toEqual([]);
  });
});

describe('admin.low-keys', () => {
  it('lists the products running low for every admin, linking to the first', async () => {
    profiles.getAdminContacts.mockResolvedValue([
      { email: 'a@toko.example', locale: 'id' },
      { email: 'c@toko.example', locale: 'en' },
    ]);
    keys.getLowKeyStock.mockResolvedValue([
      { productId: 'p1', name: { id: 'Lisensi Foto', en: 'Photo License' }, left: 3 },
      { productId: 'p2', name: { id: 'Lisensi Video', en: 'Video License' }, left: 0 },
    ]);

    const emails = await ORDER_EMAIL_BUILDERS['admin.low-keys'](buildOrderSummary(), store);

    expect(emails.map((email) => [email.key, email.message.to])).toEqual([
      ['admins-id', ['a@toko.example']],
      ['admins-en', ['c@toko.example']],
    ]);
    const english = emails[1]?.message;
    expect(english?.subject).toBe('License keys running low: Photo License, Video License');
    expect(english?.text).toContain('Photo License: 3 left');
    expect(english?.text).toContain('Video License: none left');
    expect(english?.html).toContain('http://localhost:3000/admin/products/p1');
    expect(emails[0]?.message.text).toContain('Lisensi Video: habis');
  });

  it('sends nothing once keys were added', async () => {
    profiles.getAdminContacts.mockResolvedValue([{ email: 'a@toko.example', locale: 'id' }]);
    keys.getLowKeyStock.mockResolvedValue([]);

    expect(await ORDER_EMAIL_BUILDERS['admin.low-keys'](buildOrderSummary(), store)).toEqual([]);
  });
});

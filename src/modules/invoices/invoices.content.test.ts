import { describe, expect, it } from 'vitest';

import { buildOrderSummary } from '@test/factories/order-summary';
import { STORE_PROFILE as store } from '@test/factories/store';

import { invoiceContent } from './invoices.content';

describe('invoiceContent', () => {
  it('numbers the invoice after the order and lists items, shipping and total, without tax', () => {
    const content = invoiceContent(buildOrderSummary(), store);

    expect(content.facts).toEqual([
      ['Nomor invoice', 'INV-20261210-0001'],
      ['Tanggal bayar', '10 Desember 2026 pukul 10.10 WIB'],
      ['Status', 'LUNAS'],
      ['Dibayar dengan', 'QRIS'],
    ]);
    expect(content.rows).toEqual([
      ['Kopi Gayo (250 g)', '2', 'Rp 55.000', 'Rp 110.000'],
      ['E-book Resep', '1', 'Rp 150.000', 'Rp 150.000'],
    ]);
    expect(content.totals).toEqual([
      ['Subtotal', 'Rp 260.000'],
      ['Ongkos kirim (JNE REG)', 'Rp 20.000'],
      ['Total', 'Rp 280.000'],
    ]);
    expect(JSON.stringify(content)).not.toMatch(/pajak|PPN|tax/i);
  });

  it('names the flat rate instead of its courier code', () => {
    const order = buildOrderSummary({ courier: 'flat', courierService: 'FLAT' });

    expect(invoiceContent(order, store).totals).toContainEqual([
      'Ongkos kirim (Tarif flat)',
      'Rp 20.000',
    ]);
    expect(invoiceContent({ ...order, locale: 'en' }, store).totals).toContainEqual([
      'Shipping (Flat rate)',
      'Rp 20.000',
    ]);
  });

  it('bills the customer and names where it was shipped', () => {
    const content = invoiceContent(buildOrderSummary(), store);

    expect(content.parties).toEqual([
      { title: 'Ditagihkan kepada', lines: ['Budi', 'budi@example.com', '+6281234567890'] },
      {
        title: 'Dikirim ke',
        lines: [
          'Budi (+6281234567890)',
          'Jl. Senopati 10',
          'SELONG, KEBAYORAN BARU',
          'JAKARTA SELATAN, DKI JAKARTA 12110',
        ],
      },
    ]);
  });

  it('is in English for an English order, without shipping for a digital one', () => {
    const content = invoiceContent(
      buildOrderSummary({ locale: 'en', shippingAddress: null, shippingCost: 0n, total: 260_000n }),
      store,
    );

    expect(content.facts[0]).toEqual(['Invoice number', 'INV-20261210-0001']);
    expect(content.parties.map((party) => party.title)).toEqual(['Billed to']);
    expect(content.totals.map(([label]) => label)).toEqual(['Subtotal', 'Total']);
    expect(content.rows[0]?.[0]).toBe('Gayo Coffee (250 g)');
  });

  it('thanks the customer from the store, with its contacts', () => {
    const content = invoiceContent(buildOrderSummary(), { ...store, whatsapp: null });

    expect(content.footer).toEqual([
      'Terima kasih telah berbelanja di Toko Kopi Nusantara.',
      'halo@toko.example · Bandung, Indonesia',
    ]);
  });
});

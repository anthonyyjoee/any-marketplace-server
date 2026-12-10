import { describe, expect, it } from 'vitest';

import { buildOrderSummary } from '@test/factories/order-summary';
import { STORE_PROFILE as store } from '@test/factories/store';

import { renderInvoice } from './invoices.pdf';

const pages = (pdf: Buffer) => pdf.toString('latin1').match(/\/Type \/Page\b/g)?.length ?? 0;

describe('renderInvoice', () => {
  it('makes a one-page PDF for an ordinary order', async () => {
    const pdf = await renderInvoice(buildOrderSummary(), store);

    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pages(pdf)).toBe(1);
  });

  it('goes on to a second page for a long order', async () => {
    const order = buildOrderSummary();
    const item = order.items[0];
    if (!item) throw new Error('fixture has items');
    const items = Array.from({ length: 40 }, (_, index) => ({ ...item, id: `item-${index}` }));

    expect(pages(await renderInvoice({ ...order, items }, store))).toBe(2);
  });
});

import { describe, expect, it } from 'vitest';

import { buildOrderSummary } from '@test/factories/order-summary';

import { toCustomerOrder, toCustomerOrderListItem } from './orders.customer.mapper';

describe('toCustomerOrder', () => {
  it('shows items, totals and shipping in the customer’s language', () => {
    const order = toCustomerOrder(buildOrderSummary(), 'en');

    expect(order.items[0]).toEqual({
      type: 'physical',
      name: 'Gayo Coffee',
      options: [{ name: 'Size', value: '250 g' }],
      sku: 'KOPI-250',
      price: 55_000,
      quantity: 2,
      total: 110_000,
    });
    expect([order.subtotal, order.shippingCost, order.total]).toEqual([260_000, 20_000, 280_000]);
    expect(order.shipping?.address.city).toBe('JAKARTA SELATAN');
    expect(order.shipping?.courier).toBe('jne');
    expect(order.paidAt).toBe('2026-12-10T03:10:00.000Z');
    expect(order.invoiceAvailable).toBe(true);
  });

  it('keeps the payment page only while the order is unpaid', () => {
    const paid = toCustomerOrder(buildOrderSummary(), 'id');
    const unpaid = toCustomerOrder(
      buildOrderSummary({ status: 'pending_payment', paidAt: null }),
      'id',
    );

    expect(paid.payment).toEqual({ method: 'QRIS', checkoutUrl: null, expiresAt: null });
    expect(unpaid.payment?.checkoutUrl).toBe('https://checkout-staging.xendit.co/web/inv-1');
    expect(unpaid.payment?.expiresAt).toBe('2026-12-10T03:30:00.000Z');
    expect(unpaid.invoiceAvailable).toBe(false);
  });

  it('has no shipping for an order with nothing to ship', () => {
    const order = toCustomerOrder(
      buildOrderSummary({ shippingAddress: null, courier: null, courierService: null }),
      'id',
    );

    expect(order.shipping).toBeNull();
  });
});

describe('toCustomerOrderListItem', () => {
  it('counts units and names the order by its first item', () => {
    const item = toCustomerOrderListItem(
      {
        id: 'order-1',
        number: 'INV-20261210-0001',
        status: 'paid',
        total: 280_000n,
        createdAt: new Date('2026-12-10T03:00:00Z'),
        items: [
          { nameSnapshot: { id: 'Kopi Gayo', en: 'Gayo Coffee' }, quantity: 2 },
          { nameSnapshot: { id: 'E-book Resep', en: 'Recipe E-book' }, quantity: 1 },
        ],
      },
      'id',
    );

    expect(item).toEqual({
      number: 'INV-20261210-0001',
      status: 'paid',
      total: 280_000,
      itemCount: 3,
      firstItemName: 'Kopi Gayo',
      createdAt: '2026-12-10T03:00:00.000Z',
    });
  });
});

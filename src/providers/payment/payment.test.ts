import { afterEach, describe, expect, it } from 'vitest';

import { createFakePayment } from './fake/fake.payment';
import { getPayments, setPayments } from './payment';

afterEach(() => {
  setPayments(undefined);
});

const request = {
  orderNumber: 'INV-20261210-0001',
  amount: 70_000n,
  description: 'Order',
  customer: { name: 'Budi', email: 'b@example.com', phone: '+628123' },
  items: [{ name: 'Kopi', quantity: 1, price: 70_000n }],
  shippingCost: 0n,
  expiresInSeconds: 1800,
  returnUrl: 'https://store.example/id/checkout/return',
  locale: 'id' as const,
};

describe('getPayments', () => {
  it('uses the fake provider unless Xendit is configured, once', () => {
    const payments = getPayments();

    expect(payments.name).toBe('fake');
    expect(getPayments()).toBe(payments);
  });
});

describe('fake payments', () => {
  it('sends the customer back to the store and reports the payment once paid', async () => {
    const payments = createFakePayment();

    const created = await payments.createPayment(request);
    const before = await payments.getPayment(created.providerRef);
    payments.pay(created.providerRef);
    const after = await payments.getPayment(created.providerRef);

    expect(created.checkoutUrl).toBe(request.returnUrl);
    expect(before).toMatchObject({ orderNumber: 'INV-20261210-0001', status: 'pending' });
    expect(after).toMatchObject({ status: 'paid', method: 'QRIS', amount: 70_000n });
  });

  it('sends the customer to its payment page when it has one, and can expire a payment', async () => {
    const payments = createFakePayment({ pageUrl: (ref) => `http://localhost:4000/pay/${ref}` });

    const created = await payments.createPayment(request);
    payments.expire(created.providerRef);

    expect(created.checkoutUrl).toBe(`http://localhost:4000/pay/${created.providerRef}`);
    expect(await payments.getPayment(created.providerRef)).toMatchObject({ status: 'expired' });
  });

  it('fails for a payment it never created', async () => {
    await expect(createFakePayment().getPayment('nope')).rejects.toThrow('No fake payment');
  });
});

import { afterEach, describe, expect, it } from 'vitest';

import { createFakeShipping } from './fake/fake.shipping';
import { getShipping, setShipping } from './shipping';

afterEach(() => {
  setShipping(undefined);
});

describe('getShipping', () => {
  it('uses the fake provider unless RajaOngkir is configured, once', () => {
    const shipping = getShipping();

    expect(shipping.couriers.map((courier) => courier.code)).toEqual(['jne', 'sicepat']);
    expect(getShipping()).toBe(shipping);
  });

  it('returns the provider a test put in place', () => {
    const fake = createFakeShipping();

    setShipping(fake);

    expect(getShipping()).toBe(fake);
  });
});

describe('fake shipping', () => {
  it('finds destinations by name or postal code', async () => {
    const shipping = createFakeShipping();

    const [byName, byPostalCode] = await Promise.all([
      shipping.searchDestinations('kebayoran', 5),
      shipping.searchDestinations('40614', 1),
    ]);

    expect(byName.map((destination) => destination.id)).toEqual([17544]);
    expect(byPostalCode).toHaveLength(1);
  });

  it('charges per started kilogram for each courier asked for', async () => {
    const rates = await createFakeShipping().getRates({
      originId: 4817,
      destinationId: 17544,
      weightG: 1001,
      couriers: ['jne'],
    });

    expect(rates.map((rate) => [rate.courier, rate.service, rate.cost])).toEqual([
      ['jne', 'REG', 20_000n],
      ['jne', 'YES', 40_000n],
    ]);
  });
});

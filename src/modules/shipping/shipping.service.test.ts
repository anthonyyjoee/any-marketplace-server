import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ShippingSettings } from '@/modules/settings/settings.service';
import { createFakeShipping } from '@/providers/shipping/fake/fake.shipping';
import { setShipping } from '@/providers/shipping/shipping';
import { ShippingProviderError } from '@/providers/shipping/shipping.provider';
import type { ShippingProvider } from '@/providers/shipping/shipping.provider';

import { getShippingRates, quoteShipping, searchDestinations } from './shipping.service';

const settingsService = vi.hoisted(() => ({ getShippingSettings: vi.fn() }));

vi.mock('@/modules/settings/settings.service', () => settingsService);

const BANDUNG = { id: 4817, label: 'CIPADUNG', province: 'JAWA BARAT', city: 'BANDUNG' };
const settings: ShippingSettings = {
  origin: BANDUNG,
  couriers: ['jne'],
  flatRates: { sameCity: 8_000, sameProvince: 15_000, elsewhere: 30_000 },
};

let provider: ShippingProvider;

/** Each test gets its own provider and weight, so the module's caches never answer for another. */
let weightG = 1_000;

beforeEach(() => {
  vi.resetAllMocks();
  settingsService.getShippingSettings.mockResolvedValue(settings);
  provider = createFakeShipping();
  setShipping(provider);
  weightG += 1_000;
});

afterEach(() => {
  setShipping(undefined);
});

function failing(): ShippingProvider {
  const error = new ShippingProviderError('RajaOngkir 500: Server Error', 500);
  return {
    ...createFakeShipping(),
    searchDestinations: () => Promise.reject(error),
    getRates: () => Promise.reject(error),
  };
}

describe('searchDestinations', () => {
  it('asks the provider once for the same search, however it is typed', async () => {
    const search = vi.spyOn(provider, 'searchDestinations');

    const first = await searchDestinations('  Kebayoran   Baru ');
    const second = await searchDestinations('kebayoran baru');

    expect(first.map((destination) => destination.id)).toEqual([17544]);
    expect(second).toBe(first);
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith('kebayoran baru', 10);
  });

  it('throws SHIPPING_PROVIDER_ERROR when the provider fails', async () => {
    setShipping(failing());

    await expect(searchDestinations('selong')).rejects.toMatchObject({
      code: 'SHIPPING_PROVIDER_ERROR',
      status: 502,
    });
  });
});

describe('getShippingRates', () => {
  const jakarta = { id: 17544, province: 'DKI JAKARTA', city: 'JAKARTA SELATAN' };

  it('quotes the store couriers from its origin, cheapest first, in rupiah numbers', async () => {
    const getRates = vi.spyOn(provider, 'getRates');

    const result = await getShippingRates({ destination: jakarta, weightG: 2_500 });

    expect(getRates).toHaveBeenCalledWith({
      originId: 4817,
      destinationId: 17544,
      weightG: 2_500,
      couriers: ['jne'],
    });
    expect(result).toEqual({
      source: 'live',
      rates: [
        expect.objectContaining({ courier: 'jne', service: 'REG', cost: 30_000 }),
        expect.objectContaining({ courier: 'jne', service: 'YES', cost: 60_000 }),
      ],
    });
  });

  it('asks the provider once for the same route and weight', async () => {
    const getRates = vi.spyOn(provider, 'getRates');

    await getShippingRates({ destination: jakarta, weightG });
    await getShippingRates({ destination: jakarta, weightG });

    expect(getRates).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['same city', { id: 4816, province: 'Jawa Barat', city: 'Bandung' }, 8_000],
    ['same province', { id: 1, province: 'JAWA BARAT', city: 'BEKASI' }, 15_000],
    ['elsewhere', jakarta, 30_000],
  ])('charges the flat rate for %s when the provider fails', async (_zone, destination, cost) => {
    setShipping(failing());

    const result = await getShippingRates({ destination, weightG });

    expect(result).toEqual({
      source: 'flat',
      rates: [expect.objectContaining({ courier: 'flat', service: 'FLAT', cost, etd: null })],
    });
  });

  it('charges the flat rate for elsewhere, without asking, until an origin is set', async () => {
    settingsService.getShippingSettings.mockResolvedValue({ ...settings, origin: null });
    const getRates = vi.spyOn(provider, 'getRates');

    const result = await getShippingRates({ destination: jakarta, weightG });

    expect(getRates).not.toHaveBeenCalled();
    expect(result.rates).toEqual([expect.objectContaining({ courier: 'flat', cost: 30_000 })]);
  });

  it('charges the flat rate when no courier serves the route', async () => {
    vi.spyOn(provider, 'getRates').mockResolvedValue([]);

    const result = await getShippingRates({ destination: jakarta, weightG });

    expect(result.source).toBe('flat');
  });

  it('lets unexpected errors through', async () => {
    vi.spyOn(provider, 'getRates').mockRejectedValue(new TypeError('bug'));

    await expect(getShippingRates({ destination: jakarta, weightG })).rejects.toThrow('bug');
  });
});

describe('quoteShipping', () => {
  const jakarta = { id: 17544, province: 'DKI JAKARTA', city: 'JAKARTA SELATAN' };

  it('prices the picked service as it is offered now', async () => {
    const cost = await quoteShipping(
      { destination: jakarta, weightG },
      { courier: 'jne', service: 'YES' },
    );

    expect(cost).toBe(BigInt(20_000 * Math.ceil(weightG / 1000)));
  });

  it('is null when the service is no longer offered', async () => {
    const cost = await quoteShipping(
      { destination: jakarta, weightG },
      { courier: 'tiki', service: 'REG' },
    );

    expect(cost).toBeNull();
  });

  it('quotes a weight of 0 as 1 g', async () => {
    const getRates = vi.spyOn(provider, 'getRates');

    await quoteShipping({ destination: jakarta, weightG: 0 }, { courier: 'jne', service: 'REG' });

    expect(getRates).toHaveBeenCalledWith(expect.objectContaining({ weightG: 1 }));
  });
});

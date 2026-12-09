import { describe, expect, it, vi } from 'vitest';

import { ShippingProviderError } from '../shipping.provider';
import { createRajaOngkirShipping } from './rajaongkir.shipping';

/** Responses recorded from RajaOngkir's live API (2026-12-10), trimmed to a few rows. */
const RECORDED = {
  search: {
    meta: { message: 'Success Get Domestic Destinations', code: 200, status: 'success' },
    data: [
      {
        id: 4816,
        label: '-, BANDUNG, BANDUNG, JAWA BARAT, 40614',
        province_name: 'JAWA BARAT',
        city_name: 'BANDUNG',
        district_name: 'BANDUNG',
        subdistrict_name: '-',
        zip_code: '40614',
      },
      {
        id: 4817,
        label: 'CIPADUNG, CIBIRU, BANDUNG, JAWA BARAT, 40614',
        province_name: 'JAWA BARAT',
        city_name: 'BANDUNG',
        district_name: 'CIBIRU',
        subdistrict_name: 'CIPADUNG',
        zip_code: '40614',
      },
    ],
  },
  rates: {
    meta: { message: 'Success Calculate Domestic Shipping cost', code: 200, status: 'success' },
    data: [
      {
        name: 'SiCepat Express',
        code: 'sicepat',
        service: 'HALU',
        description: 'Ekonomis',
        cost: 10500,
        etd: '2-4 day',
      },
      {
        name: 'J&T Express',
        code: 'jnt',
        service: 'EZ',
        description: 'Reguler',
        cost: 11000,
        etd: '',
      },
    ],
  },
  notFound: {
    meta: { message: 'Domestic Destinations Data not found', code: 404, status: 'error' },
    data: null,
  },
};

function answer(status: number, body: unknown) {
  return vi.fn<typeof fetch>(() => Promise.resolve(Response.json(body, { status })));
}

function shippingWith(fetchFn: typeof fetch) {
  return createRajaOngkirShipping({ apiKey: 'test-key', fetch: fetchFn });
}

function sentRequest(fetchFn: ReturnType<typeof answer>) {
  const [url, init] = fetchFn.mock.calls[0] ?? [];
  return { url: url instanceof URL ? url.href : url, init };
}

describe('RajaOngkir searchDestinations', () => {
  it('searches with the key and maps destinations, without a kelurahan for "-"', async () => {
    const fetchFn = answer(200, RECORDED.search);

    const destinations = await shippingWith(fetchFn).searchDestinations('40614', 5);

    const { url, init } = sentRequest(fetchFn);
    expect(url).toBe(
      'https://rajaongkir.komerce.id/api/v1/destination/domestic-destination?search=40614&limit=5&offset=0',
    );
    expect(init).toMatchObject({ method: 'GET', headers: { key: 'test-key' } });
    expect(destinations).toEqual([
      expect.objectContaining({ id: 4816, district: 'BANDUNG', subdistrict: null }),
      {
        id: 4817,
        label: 'CIPADUNG, CIBIRU, BANDUNG, JAWA BARAT, 40614',
        province: 'JAWA BARAT',
        city: 'BANDUNG',
        district: 'CIBIRU',
        subdistrict: 'CIPADUNG',
        postalCode: '40614',
      },
    ]);
  });

  it('returns nothing when RajaOngkir finds no destination', async () => {
    const destinations = await shippingWith(answer(404, RECORDED.notFound)).searchDestinations(
      'zzz',
      5,
    );

    expect(destinations).toEqual([]);
  });
});

describe('RajaOngkir getRates', () => {
  const request = {
    originId: 4817,
    destinationId: 17544,
    weightG: 1200,
    couriers: ['jnt', 'sicepat'],
  };

  it('asks for every courier in one form post and maps costs to rupiah', async () => {
    const fetchFn = answer(200, RECORDED.rates);

    const rates = await shippingWith(fetchFn).getRates(request);

    const { url, init } = sentRequest(fetchFn);
    expect(url).toBe('https://rajaongkir.komerce.id/api/v1/calculate/domestic-cost');
    expect(init?.method).toBe('POST');
    expect((init?.body as URLSearchParams).toString()).toBe(
      'origin=4817&destination=17544&weight=1200&courier=jnt%3Asicepat&price=lowest',
    );
    expect(rates).toEqual([
      expect.objectContaining({
        courier: 'sicepat',
        service: 'HALU',
        cost: 10_500n,
        etd: '2-4 day',
      }),
      {
        courier: 'jnt',
        courierName: 'J&T Express',
        service: 'EZ',
        description: 'Reguler',
        cost: 11_000n,
        etd: null,
      },
    ]);
  });

  it('returns no rates when no courier serves the route', async () => {
    const body = {
      meta: { message: 'Calculate Domestic Shipping Cost not found', code: 400, status: 'error' },
      data: null,
    };

    await expect(shippingWith(answer(400, body)).getRates(request)).resolves.toEqual([]);
  });

  it('throws a provider error for other failures, with RajaOngkir message', async () => {
    const body = { meta: { message: 'Missing Params', code: 400, status: 'error' }, data: null };

    await expect(shippingWith(answer(400, body)).getRates(request)).rejects.toThrow(
      new ShippingProviderError('RajaOngkir 400: Missing Params', 400),
    );
  });

  it('throws a provider error when the answer has an unexpected shape', async () => {
    const body = { meta: RECORDED.rates.meta, data: [{ code: 'jne' }] };

    await expect(shippingWith(answer(200, body)).getRates(request)).rejects.toThrow(
      'unexpected response',
    );
  });

  it('throws a provider error when RajaOngkir cannot be reached', async () => {
    const fetchFn = vi.fn<typeof fetch>(() => Promise.reject(new DOMException('', 'TimeoutError')));

    await expect(shippingWith(fetchFn).getRates(request)).rejects.toThrow(
      'RajaOngkir unreachable: TimeoutError',
    );
  });
});

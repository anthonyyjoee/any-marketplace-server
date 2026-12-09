import { AppError } from '@/lib/errors/app-error';
import { logger } from '@/lib/logger';
import { toApiAmount } from '@/lib/money';
import { createTtlCache } from '@/lib/ttl-cache';
import { getShippingSettings } from '@/modules/settings/settings.service';
import type { ShippingSettings } from '@/modules/settings/settings.service';
import { getShipping } from '@/providers/shipping/shipping';
import { ShippingProviderError } from '@/providers/shipping/shipping.provider';
import type { ShippingDestination, ShippingRate } from '@/providers/shipping/shipping.provider';

import { FLAT_RATE_COURIER, RATES_CACHE, SEARCH_CACHE, SEARCH_LIMIT } from './shipping.constants';
import type { RatesInput, ShippingRatesResponse } from './shipping.schemas';

const searches = createTtlCache<ShippingDestination[]>(SEARCH_CACHE);
const quotes = createTtlCache<ShippingRate[]>(RATES_CACHE);

/** Destinations matching the search (cached a day); 502 when the provider fails. */
export async function searchDestinations(query: string): Promise<ShippingDestination[]> {
  const key = query.trim().replace(/\s+/g, ' ').toLowerCase();
  const cached = searches.get(key);
  if (cached) return cached;
  try {
    const destinations = await getShipping().searchDestinations(key, SEARCH_LIMIT);
    searches.set(key, destinations);
    return destinations;
  } catch (error) {
    if (!(error instanceof ShippingProviderError)) throw error;
    logger.warn({ err: error }, 'destination search failed');
    throw new AppError('SHIPPING_PROVIDER_ERROR', 502, 'Destination search is unavailable');
  }
}

type Zone = keyof ShippingSettings['flatRates'];

function zoneOf(settings: ShippingSettings, destination: RatesInput['destination']): Zone {
  const { origin } = settings;
  const same = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();
  if (!origin || !same(origin.province, destination.province)) return 'elsewhere';
  return same(origin.city, destination.city) ? 'sameCity' : 'sameProvince';
}

function flatRate(
  settings: ShippingSettings,
  destination: RatesInput['destination'],
): ShippingRate {
  return {
    courier: FLAT_RATE_COURIER,
    courierName: 'Flat rate',
    service: 'FLAT',
    description: 'Flat rate',
    cost: BigInt(settings.flatRates[zoneOf(settings, destination)]),
    etd: null,
  };
}

/** Live rates of the store's couriers (cached 10 minutes); empty when unavailable. */
async function liveRates(settings: ShippingSettings, input: RatesInput): Promise<ShippingRate[]> {
  if (!settings.origin) return [];
  const request = {
    originId: settings.origin.id,
    destinationId: input.destination.id,
    weightG: input.weightG,
    couriers: settings.couriers,
  };
  const key = [request.originId, request.destinationId, request.weightG, ...request.couriers].join(
    ':',
  );
  const cached = quotes.get(key);
  if (cached) return cached;
  try {
    const rates = await getShipping().getRates(request);
    quotes.set(key, rates);
    return rates;
  } catch (error) {
    if (!(error instanceof ShippingProviderError)) throw error;
    logger.warn({ err: error }, 'shipping rates failed; using the flat rate');
    return [];
  }
}

/**
 * Rates from the store's origin to the destination for the weight (SHP-1). The store's flat rate
 * for the zone instead when there is no origin yet, the provider fails, or no courier serves it.
 */
export async function getShippingRates(input: RatesInput): Promise<ShippingRatesResponse> {
  const settings = await getShippingSettings();
  const live = await liveRates(settings, input);
  const source = live.length > 0 ? 'live' : 'flat';
  const rates = source === 'live' ? live : [flatRate(settings, input.destination)];
  return {
    source,
    rates: rates
      .toSorted((a, b) => (a.cost < b.cost ? -1 : a.cost > b.cost ? 1 : 0))
      .map((rate) => ({ ...rate, cost: toApiAmount(rate.cost) })),
  };
}

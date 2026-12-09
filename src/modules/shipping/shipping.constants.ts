/** Shortest search RajaOngkir is asked for; shorter ones match too much and waste quota. */
export const MIN_SEARCH_LENGTH = 3;
export const MAX_SEARCH_LENGTH = 100;
/** Results per search; enough to find a kelurahan among those sharing a postal code. */
export const SEARCH_LIMIT = 10;

const MINUTE_MS = 60_000;

/** Destinations hardly ever change, so a search is asked once a day. */
export const SEARCH_CACHE = { ttlMs: 24 * 60 * MINUTE_MS, maxEntries: 2_000 };
/** Courier prices change rarely, but a quote should be fresh at checkout (SHP-1). */
export const RATES_CACHE = { ttlMs: 10 * MINUTE_MS, maxEntries: 2_000 };

/** Heaviest cart quoted: 1 tonne, far above any parcel. */
export const MAX_WEIGHT_G = 1_000_000;

/** The flat rate's courier code; the store translates it. */
export const FLAT_RATE_COURIER = 'flat';

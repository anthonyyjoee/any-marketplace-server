/** A place rates can be calculated to, as the customer picks it from a search. */
export type ShippingDestination = {
  /** The provider's id for it; addresses keep it to ask for rates later. */
  id: number;
  /** Everything below in one line, as the customer sees it in the search results. */
  label: string;
  province: string;
  city: string;
  /** Kecamatan. */
  district: string;
  /** Kelurahan or desa, when the provider has one. */
  subdistrict: string | null;
  postalCode: string;
};

export type ShippingCourier = { code: string; name: string };

export type ShippingRate = {
  /** Courier code, one of the provider's `couriers`. */
  courier: string;
  courierName: string;
  /** The courier's service code, e.g. `REG`. */
  service: string;
  description: string;
  /** Whole rupiah. */
  cost: bigint;
  /** Estimated delivery time as the courier words it (`2-4 day`), when given. */
  etd: string | null;
};

export type RateRequest = {
  originId: number;
  destinationId: number;
  weightG: number;
  couriers: readonly string[];
};

export type TrackingStatus = {
  isDelivered: boolean;
  events: { at: Date; description: string }[];
};

/** Shipping rates from an outside service. The API talks to RajaOngkir only through this. */
export type ShippingProvider = {
  /** Couriers the provider can quote; the admin picks which ones the store offers. */
  couriers: readonly ShippingCourier[];
  /** Destinations whose name or postal code matches the query; empty when none do. */
  searchDestinations(query: string, limit: number): Promise<ShippingDestination[]>;
  /** Every service of the given couriers between two destinations; empty when none serve it. */
  getRates(request: RateRequest): Promise<ShippingRate[]>;
  /** Live tracking. RajaOngkir's plan has none, so it's absent and resi links are used instead. */
  track?(courier: string, trackingNo: string): Promise<TrackingStatus>;
};

/** The provider failed or answered with something unexpected; callers fall back or report 502. */
export class ShippingProviderError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'ShippingProviderError';
  }
}

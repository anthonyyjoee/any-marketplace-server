import type { ShippingDestination, ShippingProvider, ShippingRate } from '../shipping.provider';

/** A few real destinations (RajaOngkir ids), so development works without a key. */
export const FAKE_DESTINATIONS: readonly ShippingDestination[] = [
  {
    id: 17544,
    label: 'SELONG, KEBAYORAN BARU, JAKARTA SELATAN, DKI JAKARTA, 12110',
    province: 'DKI JAKARTA',
    city: 'JAKARTA SELATAN',
    district: 'KEBAYORAN BARU',
    subdistrict: 'SELONG',
    postalCode: '12110',
  },
  {
    id: 4817,
    label: 'CIPADUNG, CIBIRU, BANDUNG, JAWA BARAT, 40614',
    province: 'JAWA BARAT',
    city: 'BANDUNG',
    district: 'CIBIRU',
    subdistrict: 'CIPADUNG',
    postalCode: '40614',
  },
  {
    id: 4816,
    label: '-, BANDUNG, BANDUNG, JAWA BARAT, 40614',
    province: 'JAWA BARAT',
    city: 'BANDUNG',
    district: 'BANDUNG',
    subdistrict: null,
    postalCode: '40614',
  },
];

const SERVICES = [
  { service: 'REG', description: 'Regular', perKg: 10_000n, etd: '2-4 day' },
  { service: 'YES', description: 'Next day', perKg: 20_000n, etd: '1 day' },
];

const GRAMS_PER_KG = 1000;

/**
 * Shipping without an outside service, for development and tests: searches the destinations above
 * and charges per started kilogram, the same for every courier.
 */
export function createFakeShipping(): ShippingProvider {
  return {
    couriers: [
      { code: 'jne', name: 'JNE' },
      { code: 'sicepat', name: 'SiCepat' },
    ],
    searchDestinations(query, limit) {
      const needle = query.trim().toUpperCase();
      return Promise.resolve(
        FAKE_DESTINATIONS.filter((destination) => destination.label.includes(needle)).slice(
          0,
          limit,
        ),
      );
    },
    getRates({ weightG, couriers }) {
      const kilograms = BigInt(Math.max(1, Math.ceil(weightG / GRAMS_PER_KG)));
      const rates: ShippingRate[] = couriers.flatMap((courier) =>
        SERVICES.map(({ service, description, perKg, etd }) => ({
          courier,
          courierName: courier.toUpperCase(),
          service,
          description,
          cost: perKg * kilograms,
          etd,
        })),
      );
      return Promise.resolve(rates);
    },
  };
}

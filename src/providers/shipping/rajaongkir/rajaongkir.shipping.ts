import { z } from 'zod';

import type {
  ShippingCourier,
  ShippingDestination,
  ShippingProvider,
  ShippingRate,
} from '../shipping.provider';
import type { RajaOngkirClientConfig } from './rajaongkir.client';
import { createRajaOngkirClient } from './rajaongkir.client';
import { destinationSchema, rateSchema } from './rajaongkir.schemas';

/** Couriers RajaOngkir quotes domestic rates for (its courier availability list). */
export const RAJAONGKIR_COURIERS: readonly ShippingCourier[] = [
  { code: 'jne', name: 'JNE' },
  { code: 'jnt', name: 'J&T Express' },
  { code: 'sicepat', name: 'SiCepat' },
  { code: 'anteraja', name: 'AnterAja' },
  { code: 'pos', name: 'POS Indonesia' },
  { code: 'tiki', name: 'TIKI' },
  { code: 'ninja', name: 'Ninja Xpress' },
  { code: 'lion', name: 'Lion Parcel' },
  { code: 'ide', name: 'ID Express' },
  { code: 'sap', name: 'SAP Express' },
  { code: 'wahana', name: 'Wahana' },
  { code: 'sentral', name: 'Sentral Cargo' },
  { code: 'rex', name: 'REX' },
];

const NOT_FOUND = /not found/i;

/** RajaOngkir writes "-" where a destination has no kelurahan. */
const NO_VALUE = '-';

function toDestination(row: z.infer<typeof destinationSchema>): ShippingDestination {
  return {
    id: row.id,
    label: row.label,
    province: row.province_name,
    city: row.city_name,
    district: row.district_name,
    subdistrict: row.subdistrict_name === NO_VALUE ? null : row.subdistrict_name,
    postalCode: row.zip_code,
  };
}

function toRate(row: z.infer<typeof rateSchema>): ShippingRate {
  return {
    courier: row.code,
    courierName: row.name,
    service: row.service,
    description: row.description,
    cost: BigInt(row.cost),
    etd: row.etd.trim() === '' ? null : row.etd,
  };
}

/** Shipping rates from RajaOngkir's shipping cost API (Komerce), by searched destination. */
export function createRajaOngkirShipping(config: RajaOngkirClientConfig): ShippingProvider {
  const request = createRajaOngkirClient(config);

  return {
    couriers: RAJAONGKIR_COURIERS,
    async searchDestinations(query, limit) {
      const rows = await request({
        method: 'GET',
        path: 'destination/domestic-destination',
        query: { search: query, limit: String(limit), offset: '0' },
        data: z.array(destinationSchema),
        // 404 "Domestic Destinations Data not found".
        isEmpty: (status) => status === 404,
        empty: [],
      });
      return rows.map(toDestination);
    },
    async getRates({ originId, destinationId, weightG, couriers }) {
      const rows = await request({
        method: 'POST',
        path: 'calculate/domestic-cost',
        form: {
          origin: String(originId),
          destination: String(destinationId),
          weight: String(weightG),
          courier: couriers.join(':'),
          price: 'lowest',
        },
        data: z.array(rateSchema),
        // 400 "Calculate Domestic Shipping Cost not found": no courier serves the route. Other 400s
        // ("Missing Params") are errors.
        isEmpty: (status, message) => status === 400 && NOT_FOUND.test(message),
        empty: [],
      });
      return rows.map(toRate);
    },
  };
}

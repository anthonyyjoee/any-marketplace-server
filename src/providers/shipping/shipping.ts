import { env } from '@/config/env';

import { createFakeShipping } from './fake/fake.shipping';
import { createRajaOngkirShipping } from './rajaongkir/rajaongkir.shipping';
import type { ShippingProvider } from './shipping.provider';

let provider: ShippingProvider | undefined;

/** The app's shipping provider, chosen by `SHIPPING_PROVIDER` and created on first use. */
export function getShipping(): ShippingProvider {
  provider ??=
    env.SHIPPING_PROVIDER === 'rajaongkir' && env.RAJAONGKIR_API_KEY
      ? createRajaOngkirShipping({ apiKey: env.RAJAONGKIR_API_KEY })
      : createFakeShipping();
  return provider;
}

/** Replaces the provider, for tests. */
export function setShipping(shipping: ShippingProvider | undefined): void {
  provider = shipping;
}

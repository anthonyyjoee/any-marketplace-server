import type { Address } from '@/generated/prisma/client';
import type { ShippingDestination } from '@/lib/address-fields';

import type { AddressData } from './addresses.repository';
import type { AddressResponse } from './addresses.schemas';

export function toAddressResponse(address: Address): AddressResponse {
  return {
    id: address.id,
    recipient: address.recipient,
    phone: address.phone,
    line: address.line,
    destination: {
      id: address.rajaongkirDestinationId,
      province: address.province,
      city: address.city,
      district: address.district,
      subdistrict: address.subdistrict,
      postalCode: address.postalCode,
    },
    isDefault: address.isDefault,
    createdAt: address.createdAt.toISOString(),
  };
}

/** The columns for the given fields; a field not sent stays out. */
export function toAddressData(fields: {
  recipient?: string;
  phone?: string;
  line?: string;
  destination?: ShippingDestination;
}): Partial<AddressData> {
  const { destination, ...rest } = fields;
  return {
    ...rest,
    ...(destination && {
      rajaongkirDestinationId: destination.id,
      province: destination.province,
      city: destination.city,
      district: destination.district,
      subdistrict: destination.subdistrict,
      postalCode: destination.postalCode,
    }),
  };
}

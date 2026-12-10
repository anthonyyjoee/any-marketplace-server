import { describe, expect, it } from 'vitest';

import { toAddressData, toAddressResponse } from './addresses.mapper';

const destination = {
  id: 17544,
  province: 'DKI JAKARTA',
  city: 'JAKARTA SELATAN',
  district: 'KEBAYORAN BARU',
  subdistrict: null,
  postalCode: '12110',
};

describe('toAddressData', () => {
  it('spreads the destination into its columns', () => {
    expect(toAddressData({ recipient: 'Budi', destination })).toEqual({
      recipient: 'Budi',
      rajaongkirDestinationId: 17544,
      province: 'DKI JAKARTA',
      city: 'JAKARTA SELATAN',
      district: 'KEBAYORAN BARU',
      subdistrict: null,
      postalCode: '12110',
    });
  });

  it('leaves out what wasn’t sent', () => {
    expect(toAddressData({ line: 'Jl. Senopati 10' })).toEqual({ line: 'Jl. Senopati 10' });
  });
});

describe('toAddressResponse', () => {
  it('gives the destination back as checkout takes it', () => {
    const response = toAddressResponse({
      id: 'a1',
      userId: 'u1',
      recipient: 'Budi',
      phone: '+6281234567890',
      line: 'Jl. Senopati 10',
      rajaongkirDestinationId: 17544,
      province: 'DKI JAKARTA',
      city: 'JAKARTA SELATAN',
      district: 'KEBAYORAN BARU',
      subdistrict: null,
      postalCode: '12110',
      isDefault: true,
      createdAt: new Date('2026-12-10T03:00:00Z'),
      updatedAt: new Date('2026-12-10T03:00:00Z'),
    });

    expect(response).toEqual({
      id: 'a1',
      recipient: 'Budi',
      phone: '+6281234567890',
      line: 'Jl. Senopati 10',
      destination,
      isDefault: true,
      createdAt: '2026-12-10T03:00:00.000Z',
    });
  });
});

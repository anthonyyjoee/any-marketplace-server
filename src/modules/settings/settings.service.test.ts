import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { revalidateStore } from '@/lib/revalidate';
import { setEmail } from '@/providers/email/email';
import { createFakeEmail } from '@/providers/email/fake/fake.email';
import { createFakeShipping } from '@/providers/shipping/fake/fake.shipping';
import { setShipping } from '@/providers/shipping/shipping';

import {
  DEFAULT_SHIPPING_SETTINGS,
  DEFAULT_STORE_SETTINGS,
  NO_SOCIAL_LINKS,
} from './settings.constants';
import type { ShippingSettings } from './settings.schemas';
import {
  getShippingSettings,
  getShippingSettingsForAdmin,
  getStore,
  getStoreSettings,
  getStoreSettingsForAdmin,
  saveShippingSettings,
  saveStoreSettings,
} from './settings.service';

const repository = vi.hoisted(() => ({ findSettingValue: vi.fn(), saveSettingValue: vi.fn() }));

vi.mock('./settings.repository', () => repository);
vi.mock('@/lib/revalidate', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  revalidateStore: vi.fn(),
}));

const saved: ShippingSettings = {
  origin: {
    id: 4817,
    label: 'CIPADUNG, CIBIRU, BANDUNG, JAWA BARAT, 40614',
    province: 'JAWA BARAT',
    city: 'BANDUNG',
  },
  couriers: ['sicepat'],
  flatRates: { sameCity: 8_000, sameProvince: 15_000, elsewhere: 30_000 },
};

beforeEach(() => {
  vi.resetAllMocks();
  setShipping(createFakeShipping());
  setEmail(createFakeEmail());
});

afterEach(() => {
  setShipping(undefined);
  setEmail(undefined);
});

describe('getShippingSettings', () => {
  it('is the defaults until the admin saves settings', async () => {
    repository.findSettingValue.mockResolvedValue(null);

    expect(await getShippingSettings()).toEqual(DEFAULT_SHIPPING_SETTINGS);
    expect(repository.findSettingValue).toHaveBeenCalledWith('shipping');
  });

  it('is what the admin saved', async () => {
    repository.findSettingValue.mockResolvedValue(saved);

    expect(await getShippingSettings()).toEqual(saved);
  });

  it('is the defaults when the stored document no longer fits', async () => {
    repository.findSettingValue.mockResolvedValue({ couriers: 'jne' });

    expect(await getShippingSettings()).toEqual(DEFAULT_SHIPPING_SETTINGS);
  });
});

describe('getShippingSettingsForAdmin', () => {
  it('adds the couriers the provider can quote', async () => {
    repository.findSettingValue.mockResolvedValue(saved);

    expect(await getShippingSettingsForAdmin()).toEqual({
      ...saved,
      availableCouriers: [
        { code: 'jne', name: 'JNE' },
        { code: 'sicepat', name: 'SiCepat' },
      ],
    });
  });
});

describe('saveShippingSettings', () => {
  it('saves the settings', async () => {
    const result = await saveShippingSettings(saved);

    expect(repository.saveSettingValue).toHaveBeenCalledWith('shipping', saved);
    expect(result).toMatchObject(saved);
  });

  it('throws VALIDATION_ERROR naming each courier the provider cannot quote', async () => {
    const input = { ...saved, couriers: ['jne', 'pigeon'] };

    await expect(saveShippingSettings(input)).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ path: 'body.couriers.1', message: 'Unknown courier' }],
    });
    expect(repository.saveSettingValue).not.toHaveBeenCalled();
  });
});

describe('store settings', () => {
  const store = {
    profile: { name: 'Toko', email: 'halo@toko.example', whatsapp: null, address: 'Bandung' },
    emailSender: { name: 'Toko', replyTo: null },
  };

  it('is the brand details until the admin saves them, or when the stored ones are invalid', async () => {
    repository.findSettingValue.mockResolvedValueOnce(null).mockResolvedValueOnce({ old: true });

    expect(await getStoreSettings()).toEqual(DEFAULT_STORE_SETTINGS);
    expect(await getStoreSettings()).toEqual(DEFAULT_STORE_SETTINGS);
    expect(repository.findSettingValue).toHaveBeenCalledWith('store');
  });

  const social = { ...NO_SOCIAL_LINKS, instagram: 'https://instagram.com/toko' };

  it('reads settings saved before social links existed as having none', async () => {
    repository.findSettingValue.mockResolvedValue(store);

    expect(await getStoreSettings()).toEqual({ ...store, social: NO_SOCIAL_LINKS });
  });

  it('saves them, and tells the admin no address sends emails while they are faked', async () => {
    const settings = { ...store, social };
    repository.findSettingValue.mockResolvedValue(settings);

    expect(await saveStoreSettings(settings)).toEqual({ ...settings, senderAddress: null });
    expect(repository.saveSettingValue).toHaveBeenCalledWith('store', settings);
    expect(await getStoreSettingsForAdmin()).toEqual({ ...settings, senderAddress: null });
  });

  it('refreshes the store’s pages after a save', async () => {
    repository.findSettingValue.mockResolvedValue(store);

    await saveStoreSettings({ ...store, social });

    expect(revalidateStore).toHaveBeenCalledExactlyOnceWith(['store']);
  });

  it('gives the store the profile and social links, without the email sender', async () => {
    repository.findSettingValue.mockResolvedValue({ ...store, social });

    expect(await getStore()).toEqual({ ...store.profile, social });
  });

  it('keeps the saved social links when a save leaves them out', async () => {
    repository.findSettingValue.mockResolvedValue({ ...store, social });

    expect(await saveStoreSettings(store)).toEqual({ ...store, social, senderAddress: null });
    expect(repository.saveSettingValue).toHaveBeenCalledWith('store', { ...store, social });
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { buildProfile } from '@test/factories/profiles';

import { toProfileResponse } from './profiles.mapper';
import { exportAccount, getProfile, updateProfile } from './profiles.service';

const repository = vi.hoisted(() => ({
  findProfileById: vi.fn(),
  updateProfileById: vi.fn(),
  findConsentedAt: vi.fn(),
}));
const addresses = vi.hoisted(() => ({ listAddresses: vi.fn() }));
const orders = vi.hoisted(() => ({ exportMyOrders: vi.fn() }));

vi.mock('./profiles.repository', () => repository);
vi.mock('@/modules/addresses/addresses.service', () => addresses);
vi.mock('@/modules/orders/orders.customer.service', () => orders);

beforeEach(() => {
  repository.findProfileById.mockReset();
  repository.updateProfileById.mockReset();
});

describe('getProfile', () => {
  it('throws NOT_FOUND when the profile is missing', async () => {
    repository.findProfileById.mockResolvedValue(null);

    await expect(getProfile('missing')).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
  });
});

describe('updateProfile', () => {
  it('saves only the given fields', async () => {
    const profile = buildProfile();
    repository.findProfileById.mockResolvedValue(profile);
    repository.updateProfileById.mockResolvedValue({ ...profile, locale: 'en' });

    const updated = await updateProfile(profile.id, { locale: 'en' });

    expect(repository.updateProfileById).toHaveBeenCalledWith(profile.id, { locale: 'en' });
    expect(updated.locale).toBe('en');
  });

  it('does not write when the profile is missing', async () => {
    repository.findProfileById.mockResolvedValue(null);

    await expect(updateProfile('missing', { name: 'X' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(repository.updateProfileById).not.toHaveBeenCalled();
  });
});

describe('toProfileResponse', () => {
  it('adds the email from the token and sends dates as ISO strings', () => {
    expect(toProfileResponse(buildProfile(), 'siti@example.com')).toEqual({
      id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
      email: 'siti@example.com',
      name: 'Siti Rahma',
      phone: null,
      role: 'customer',
      locale: 'id',
      createdAt: '2026-12-04T03:15:00.000Z',
    });
  });
});

describe('exportAccount', () => {
  const user = { id: '7c9e6679-7425-40de-944b-e07fc1f90ae7', email: 'siti@example.com' };
  const now = new Date('2026-12-10T05:00:00.000Z');

  beforeEach(() => {
    addresses.listAddresses.mockResolvedValue([{ id: 'address-1' }]);
    orders.exportMyOrders.mockResolvedValue([{ number: 'INV-20261210-0001' }]);
  });

  it('gathers the profile, consent, addresses and orders in the profile language', async () => {
    repository.findProfileById.mockResolvedValue(buildProfile({ locale: 'en' }));
    repository.findConsentedAt.mockResolvedValue('2026-12-04T03:15:00Z');

    const data = await exportAccount(user, now);

    expect(orders.exportMyOrders).toHaveBeenCalledWith(user.id, 'en');
    expect(data).toMatchObject({
      exportedAt: '2026-12-10T05:00:00.000Z',
      profile: { id: user.id, email: 'siti@example.com', locale: 'en' },
      consent: { acceptedAt: '2026-12-04T03:15:00.000Z' },
      addresses: [{ id: 'address-1' }],
      orders: [{ number: 'INV-20261210-0001' }],
    });
  });

  it('leaves the consent time empty when none or a malformed one was recorded', async () => {
    repository.findProfileById.mockResolvedValue(buildProfile());
    repository.findConsentedAt.mockResolvedValueOnce(null).mockResolvedValueOnce('yesterday');

    expect((await exportAccount(user, now)).consent.acceptedAt).toBeNull();
    expect((await exportAccount(user, now)).consent.acceptedAt).toBeNull();
  });

  it('throws NOT_FOUND without a profile', async () => {
    repository.findProfileById.mockResolvedValue(null);

    await expect(exportAccount(user, now)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

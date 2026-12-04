import { beforeEach, describe, expect, it, vi } from 'vitest';

import { buildProfile } from '@test/factories/profiles';

import { toProfileResponse } from './profiles.mapper';
import { getProfile, updateProfile } from './profiles.service';

const repository = vi.hoisted(() => ({
  findProfileById: vi.fn(),
  updateProfileById: vi.fn(),
}));

vi.mock('./profiles.repository', () => repository);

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

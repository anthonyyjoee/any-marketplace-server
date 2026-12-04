import type { Profile } from '@/generated/prisma/client';

/** An in-memory profile row for unit tests (no database). */
export function buildProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
    name: 'Siti Rahma',
    phone: null,
    role: 'customer',
    locale: 'id',
    createdAt: new Date('2026-12-04T03:15:00.000Z'),
    updatedAt: new Date('2026-12-04T03:15:00.000Z'),
    ...overrides,
  };
}

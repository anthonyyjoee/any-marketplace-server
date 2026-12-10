import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSignedInUser, deleteUser } from '@test/factories/auth';
import type { SignedInUser } from '@test/factories/auth';

import { verifyAccessToken } from './verify-token';

let user: SignedInUser;

beforeAll(async () => {
  user = await createSignedInUser();
});

afterAll(async () => {
  await deleteUser(user.id);
});

describe('verifyAccessToken', () => {
  it('returns the user for a valid access token', async () => {
    await expect(verifyAccessToken(user.accessToken)).resolves.toEqual({
      id: user.id,
      email: user.email,
      aal: 'aal1',
    });
  });

  it('returns null when the signature has been tampered with', async () => {
    const tampered = `${user.accessToken.slice(0, -4)}AAAA`;

    await expect(verifyAccessToken(tampered)).resolves.toBeNull();
  });

  it('returns null for something that is not a JWT', async () => {
    await expect(verifyAccessToken('not-a-token')).resolves.toBeNull();
  });
});

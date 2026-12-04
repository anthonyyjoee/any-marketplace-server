import express from 'express';
import type { Request, RequestHandler, Response } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { errorHandler } from '@/lib/errors/error-handler';

import { optionalAuth, requireAdmin, requireAuth } from './middleware';
import type * as VerifyToken from './verify-token';
import type { AuthUser } from './verify-token';

const mocks = vi.hoisted(() => ({
  verifyAccessToken: vi.fn<(token: string) => Promise<AuthUser | null>>(),
  findProfile: vi.fn<() => Promise<{ role: 'customer' | 'admin' } | null>>(),
}));

vi.mock('./verify-token', async () => ({
  ...(await vi.importActual<typeof VerifyToken>('./verify-token')),
  verifyAccessToken: mocks.verifyAccessToken,
}));
vi.mock('@/lib/db', () => ({ prisma: { profile: { findUnique: mocks.findProfile } } }));

const USER = { id: '7c9e6679-7425-40de-944b-e07fc1f90ae7', email: 'siti@example.com' };

function appWith(...guards: (RequestHandler | RequestHandler[])[]) {
  const app = express();
  app.get('/', guards.flat(), (req: Request, res: Response) => {
    res.json({ user: req.user ?? null });
  });
  app.use(errorHandler);
  return app;
}

function errorCode(response: request.Response): string {
  return (response.body as { error: { code: string } }).error.code;
}

beforeEach(() => {
  mocks.verifyAccessToken.mockImplementation((token) =>
    Promise.resolve(token === 'valid' ? USER : null),
  );
  mocks.findProfile.mockReset();
});

describe('optionalAuth', () => {
  it('lets guests through without a user', async () => {
    const response = await request(appWith(optionalAuth)).get('/');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ user: null });
  });

  it('sets the user for a valid token', async () => {
    const response = await request(appWith(optionalAuth))
      .get('/')
      .auth('valid', { type: 'bearer' });

    expect(response.body).toEqual({ user: USER });
  });

  it('rejects an invalid token instead of treating the caller as a guest', async () => {
    const response = await request(appWith(optionalAuth))
      .get('/')
      .auth('expired', { type: 'bearer' });

    expect(response.status).toBe(401);
    expect(errorCode(response)).toBe('UNAUTHENTICATED');
  });
});

describe('requireAuth', () => {
  it('returns 401 without a token', async () => {
    const response = await request(appWith(requireAuth)).get('/');

    expect(response.status).toBe(401);
    expect(errorCode(response)).toBe('UNAUTHENTICATED');
  });

  it('returns 401 for an invalid token', async () => {
    const response = await request(appWith(requireAuth))
      .get('/')
      .auth('forged', { type: 'bearer' });

    expect(response.status).toBe(401);
  });

  it('sets the user for a valid token', async () => {
    const response = await request(appWith(requireAuth)).get('/').auth('valid', { type: 'bearer' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ user: USER });
  });
});

describe('requireAdmin', () => {
  it('returns 401 without a token', async () => {
    const response = await request(appWith(requireAdmin)).get('/');

    expect(response.status).toBe(401);
  });

  it('returns 403 for a customer', async () => {
    mocks.findProfile.mockResolvedValue({ role: 'customer' });

    const response = await request(appWith(requireAdmin))
      .get('/')
      .auth('valid', { type: 'bearer' });

    expect(response.status).toBe(403);
    expect(errorCode(response)).toBe('FORBIDDEN');
  });

  it('returns 403 when the user has no profile', async () => {
    mocks.findProfile.mockResolvedValue(null);

    const response = await request(appWith(requireAdmin))
      .get('/')
      .auth('valid', { type: 'bearer' });

    expect(response.status).toBe(403);
  });

  it('lets an admin through', async () => {
    mocks.findProfile.mockResolvedValue({ role: 'admin' });

    const response = await request(appWith(requireAdmin))
      .get('/')
      .auth('valid', { type: 'bearer' });

    expect(response.status).toBe(200);
  });
});

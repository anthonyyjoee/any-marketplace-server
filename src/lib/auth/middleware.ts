import type { Request, RequestHandler } from 'express';

import { env } from '@/config/env';
import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors/app-error';

import { readBearerToken, verifyAccessToken } from './verify-token';
import type { AuthUser } from './verify-token';

function invalidToken(): AppError {
  return new AppError('UNAUTHENTICATED', 401, 'Access token is invalid or expired');
}

async function userFromToken(token: string): Promise<AuthUser> {
  const user = await verifyAccessToken(token);
  if (!user) throw invalidToken();
  return user;
}

/** For public routes that behave differently for signed-in users. A bad token is still a 401. */
export const optionalAuth: RequestHandler = async (req, _res, next) => {
  const token = readBearerToken(req.headers.authorization);
  if (token) req.user = await userFromToken(token);
  next();
};

/** Rejects requests without a valid access token (401 UNAUTHENTICATED). */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token = readBearerToken(req.headers.authorization);
  if (!token) throw new AppError('UNAUTHENTICATED', 401, 'Sign-in required');
  req.user = await userFromToken(token);
  next();
};

const requireAdminRole: RequestHandler = async (req, _res, next) => {
  const profile = await prisma.profile.findUnique({
    where: { id: signedInUser(req).id },
    select: { role: true },
  });
  if (profile?.role !== 'admin') throw new AppError('FORBIDDEN', 403, 'Admins only');
  if (env.ADMIN_REQUIRE_MFA && signedInUser(req).aal !== 'aal2') {
    throw new AppError('MFA_REQUIRED', 403, 'Sign in with your second factor to continue');
  }
  next();
};

/**
 * For `/admin/*`: a valid token (401 otherwise) whose profile has the admin role (403 FORBIDDEN
 * otherwise). With ADMIN_REQUIRE_MFA on, the session must also be two-factor (403 MFA_REQUIRED).
 */
export const requireAdmin: RequestHandler[] = [requireAuth, requireAdminRole];

/** The user set by requireAuth; for handlers that run after it. */
export function signedInUser(req: Request): AuthUser {
  if (!req.user) throw new AppError('UNAUTHENTICATED', 401, 'Sign-in required');
  return req.user;
}

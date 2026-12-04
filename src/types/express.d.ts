import type { AuthUser } from '@/lib/auth/verify-token';

declare global {
  namespace Express {
    interface Request {
      /** Set by optionalAuth/requireAuth when the request carries a valid access token. */
      user?: AuthUser;
    }
  }
}

export {};

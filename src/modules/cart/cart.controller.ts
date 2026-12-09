import type { Request, Response } from 'express';

import { ok } from '@/lib/respond';
import type { ValidatedRequest } from '@/lib/validate';

import { hashCartToken, readCartToken } from './cart.cookie';
import type { CartOwner } from './cart.repository';
import type { cartQuery } from './cart.schemas';
import { getCart } from './cart.service';

type CartRequest = ValidatedRequest<{ query: typeof cartQuery }>;

/** A signed-in customer's cart; otherwise the guest's by their cookie, if they have one. */
export function cartOwner(req: Request): CartOwner | null {
  if (req.user) return { userId: req.user.id };
  const token = readCartToken(req);
  return token ? { guestTokenHash: hashCartToken(token) } : null;
}

export async function get(req: Request, res: Response): Promise<void> {
  const { query } = req as unknown as CartRequest;
  ok(res, await getCart(cartOwner(req), query.locale));
}

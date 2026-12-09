import type { Request, Response } from 'express';

import { signedInUser } from '@/lib/auth/middleware';
import { ok } from '@/lib/respond';
import type { ValidatedRequest } from '@/lib/validate';

import {
  clearCartCookie,
  hashCartToken,
  newCartToken,
  readCartToken,
  setCartCookie,
} from './cart.cookie';
import type { CartOwner } from './cart.repository';
import type { addItemBody, cartLineParams, cartQuery, updateItemBody } from './cart.schemas';
import { addItem, getCart, mergeGuestCart, removeItem, updateItem } from './cart.service';

type CartRequest = ValidatedRequest<{ query: typeof cartQuery }>;
type AddRequest = ValidatedRequest<{ query: typeof cartQuery; body: typeof addItemBody }>;
type LineRequest = ValidatedRequest<{ params: typeof cartLineParams; query: typeof cartQuery }>;
type UpdateRequest = ValidatedRequest<{
  params: typeof cartLineParams;
  query: typeof cartQuery;
  body: typeof updateItemBody;
}>;

/** A signed-in customer's cart; otherwise the guest's by their cookie, if they have one. */
export function cartOwner(req: Request): CartOwner | null {
  if (req.user) return { userId: req.user.id };
  const token = readCartToken(req);
  return token ? { guestTokenHash: hashCartToken(token) } : null;
}

/**
 * The cart a change goes to. A guest gets a cookie for 30 more days, and a new token when they
 * have none, so their first item starts a cart.
 */
function ownerForChange(req: Request, res: Response): CartOwner {
  if (req.user) return { userId: req.user.id };
  const token = readCartToken(req) ?? newCartToken();
  setCartCookie(res, token);
  return { guestTokenHash: hashCartToken(token) };
}

export async function get(req: Request, res: Response): Promise<void> {
  const { query } = req as unknown as CartRequest;
  ok(res, await getCart(cartOwner(req), query.locale));
}

export async function add(req: Request, res: Response): Promise<void> {
  const { query, body } = req as unknown as AddRequest;
  ok(res, await addItem(ownerForChange(req, res), body, query.locale));
}

export async function update(req: Request, res: Response): Promise<void> {
  const { params, query, body } = req as unknown as UpdateRequest;
  ok(res, await updateItem(cartOwner(req), params.id, body.quantity, query.locale));
}

export async function remove(req: Request, res: Response): Promise<void> {
  const { params, query } = req as unknown as LineRequest;
  ok(res, await removeItem(cartOwner(req), params.id, query.locale));
}

/** After sign-in: the guest cart of the cookie joins the account's, and the cookie goes. */
export async function merge(req: Request, res: Response): Promise<void> {
  const { query } = req as unknown as CartRequest;
  const token = readCartToken(req);
  const cart = await mergeGuestCart(
    signedInUser(req).id,
    token ? hashCartToken(token) : null,
    query.locale,
  );
  if (token) clearCartCookie(res);
  ok(res, cart);
}

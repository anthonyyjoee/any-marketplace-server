import { prisma } from '@/lib/db';
import type { Transaction } from '@/lib/db';
import { AppError } from '@/lib/errors/app-error';
import type { Locale } from '@/lib/localized';

import { MAX_CART_LINES } from './cart.constants';
import { maxQuantity, toCartResponse } from './cart.mapper';
import {
  countInPool,
  countLines,
  createLine,
  deleteCart,
  deleteCartOf,
  deleteOwnedLine,
  findCart,
  findLine,
  findLineVariant,
  findOwnedLine,
  setLineQuantity,
  upsertCart,
} from './cart.repository';
import type { CartLineRow, CartOwner } from './cart.repository';
import type { AddItemBody, CartResponse } from './cart.schemas';

export type { CartLineRow, CartOwner };

/** The owner's cart in one language; empty when they have none yet. */
export async function getCart(owner: CartOwner | null, locale: Locale): Promise<CartResponse> {
  return toCartResponse(owner ? await findCart(owner) : null, locale);
}

/**
 * The cart as checkout reads it, in checkout's transaction when given one: its rows, and the
 * cart as the store shows it (totals, and any line that can't be bought).
 */
export async function readCartForCheckout(
  owner: CartOwner,
  locale: Locale,
  tx?: Transaction,
): Promise<{ rows: CartLineRow[]; cart: CartResponse }> {
  const found = await findCart(owner, tx);
  return { rows: found?.items ?? [], cart: toCartResponse(found, locale) };
}

/** Empties the owner's cart once its lines became an order. */
export async function emptyCart(owner: CartOwner): Promise<void> {
  await deleteCartOf(owner);
}

const notInCart = () => new AppError('NOT_FOUND', 404, 'This line is not in the cart');

type Client = Parameters<typeof countLines>[0];

/** The most a line of `variant` in the cart can hold, given the cart's other lines. */
async function available(db: Client, cartId: string, variant: CartLineRow['variant']) {
  const others =
    variant.product.type === 'physical'
      ? await countInPool(db, cartId, variant.stockPool.id, variant.id)
      : 0;
  return maxQuantity(variant, others);
}

/** More than can be bought: `available` is the most the line can hold, `inCart` what it has. */
function outOfStock(available: number, inCart: number): AppError {
  return new AppError('OUT_OF_STOCK', 409, 'Not enough in stock', { available, inCart });
}

/**
 * Adds a variant to the owner's cart, creating the cart on first use; a variant already in it
 * gets the quantity added. The line can't hold more than is in stock (CART-2), and a variant that
 * isn't on sale can't be added at all.
 */
export async function addItem(
  owner: CartOwner,
  { variantId, quantity }: AddItemBody,
  locale: Locale,
): Promise<CartResponse> {
  const variant = await findLineVariant(variantId);
  if (!variant || variant.product.status !== 'active' || !variant.isActive) {
    throw new AppError('NOT_FOUND', 404, 'This product is not on sale');
  }
  await prisma.$transaction(async (tx) => {
    const cart = await upsertCart(tx, owner);
    const line = await findLine(tx, cart.id, variantId);
    const inCart = line?.quantity ?? 0;
    const max = await available(tx, cart.id, variant);
    if (inCart + quantity > max) throw outOfStock(max, inCart);
    if (line) {
      await setLineQuantity(tx, line.id, inCart + quantity);
      return;
    }
    if ((await countLines(tx, cart.id)) >= MAX_CART_LINES) {
      throw new AppError('CART_FULL', 409, 'The cart is full', { max: MAX_CART_LINES });
    }
    await createLine(tx, cart.id, variantId, quantity);
  });
  return getCart(owner, locale);
}

/** Sets a line's quantity, up to what is in stock now. */
export async function updateItem(
  owner: CartOwner | null,
  lineId: string,
  quantity: number,
  locale: Locale,
): Promise<CartResponse> {
  const line = owner ? await findOwnedLine(owner, lineId) : null;
  if (!owner || !line) throw notInCart();
  const max = await available(prisma, line.cartId, line.variant);
  if (quantity > max) throw outOfStock(max, line.quantity);
  await setLineQuantity(prisma, line.id, quantity);
  return getCart(owner, locale);
}

export async function removeItem(
  owner: CartOwner | null,
  lineId: string,
  locale: Locale,
): Promise<CartResponse> {
  if (!owner || !(await deleteOwnedLine(owner, lineId))) throw notInCart();
  return getCart(owner, locale);
}

/**
 * Moves a guest's cart into the account they just signed in to (CART-1): a variant in both gets
 * the quantities added, up to what is in stock, and lines past the cart's limit are dropped. The
 * guest cart is then deleted. Without one, this is the account's cart as it is.
 */
export async function mergeGuestCart(
  userId: string,
  guestTokenHash: string | null,
  locale: Locale,
): Promise<CartResponse> {
  const owner = { userId };
  if (!guestTokenHash) return getCart(owner, locale);
  await prisma.$transaction(async (tx) => {
    const guest = await findCart({ guestTokenHash }, tx);
    if (!guest) return;
    const cart = await upsertCart(tx, owner);
    let lines = await countLines(tx, cart.id);
    for (const item of guest.items) {
      const line = await findLine(tx, cart.id, item.variantId);
      const total = (line?.quantity ?? 0) + item.quantity;
      // A sold-out line keeps its quantity, so the cart can say it's sold out.
      const max = await available(tx, cart.id, item.variant);
      const quantity = max > 0 ? Math.min(total, max) : total;
      if (line) {
        await setLineQuantity(tx, line.id, quantity);
      } else if (lines < MAX_CART_LINES) {
        await createLine(tx, cart.id, item.variantId, quantity);
        lines += 1;
      }
    }
    await deleteCart(tx, guest.id);
  });
  return getCart(owner, locale);
}

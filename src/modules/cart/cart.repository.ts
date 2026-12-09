import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';

/** Who a cart belongs to: a signed-in customer, or a guest by the hash of their cookie. */
export type CartOwner = { userId: string } | { guestTokenHash: string };

/** What a cart line needs: the variant with its product, main image and unused license keys. */
const cartLine = {
  variant: {
    select: {
      id: true,
      sku: true,
      optionValues: true,
      price: true,
      compareAtPrice: true,
      stockPool: { select: { id: true, stock: true } },
      weightG: true,
      isActive: true,
      product: {
        select: {
          id: true,
          type: true,
          status: true,
          digitalDelivery: true,
          slugId: true,
          slugEn: true,
          nameId: true,
          nameEn: true,
          options: true,
          images: {
            select: { url: true, altId: true, altEn: true },
            orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }],
            take: 1,
          },
          _count: { select: { licenseKeys: { where: { orderItemId: null } } } },
        },
      },
    },
  },
} as const satisfies Prisma.CartItemInclude;

const cartWithLines = {
  items: { include: cartLine, orderBy: { createdAt: 'asc' } },
} as const satisfies Prisma.CartInclude;

export type CartWithLines = Prisma.CartGetPayload<{ include: typeof cartWithLines }>;
export type CartLineRow = CartWithLines['items'][number];

type Client = Prisma.TransactionClient | typeof prisma;

export async function findCart(
  owner: CartOwner,
  db: Client = prisma,
): Promise<CartWithLines | null> {
  return db.cart.findUnique({ where: owner, include: cartWithLines });
}

/** A variant as a cart line shows it, to check it can be added. */
export async function findLineVariant(id: string): Promise<CartLineRow['variant'] | null> {
  return prisma.productVariant.findUnique({ where: { id }, select: cartLine.variant.select });
}

/** The owner's cart, created on first use; its update time moves, so it isn't cleaned up. */
export async function upsertCart(db: Client, owner: CartOwner): Promise<{ id: string }> {
  return db.cart.upsert({
    where: owner,
    create: owner,
    update: { updatedAt: new Date() },
    select: { id: true },
  });
}

export async function findLine(
  db: Client,
  cartId: string,
  variantId: string,
): Promise<{ id: string; quantity: number } | null> {
  return db.cartItem.findUnique({
    where: { cartId_variantId: { cartId, variantId } },
    select: { id: true, quantity: true },
  });
}

/**
 * How many units the cart's other lines (not `variantId`'s) take from a stock pool: variants that
 * differ only in an option that doesn't split stock share one.
 */
export async function countInPool(
  db: Client,
  cartId: string,
  stockPoolId: string,
  variantId: string,
): Promise<number> {
  const { _sum } = await db.cartItem.aggregate({
    where: { cartId, variantId: { not: variantId }, variant: { stockPoolId } },
    _sum: { quantity: true },
  });
  return _sum.quantity ?? 0;
}

export async function countLines(db: Client, cartId: string): Promise<number> {
  return db.cartItem.count({ where: { cartId } });
}

export async function createLine(
  db: Client,
  cartId: string,
  variantId: string,
  quantity: number,
): Promise<void> {
  await db.cartItem.create({ data: { cartId, variantId, quantity } });
}

export async function setLineQuantity(db: Client, id: string, quantity: number): Promise<void> {
  await db.cartItem.update({ where: { id }, data: { quantity } });
}

/** One line of the owner's cart with its variant; null when it isn't theirs. */
export async function findOwnedLine(owner: CartOwner, id: string): Promise<CartLineRow | null> {
  return prisma.cartItem.findFirst({ where: { id, cart: owner }, include: cartLine });
}

/** Deletes one line of the owner's cart; false when it isn't theirs. */
export async function deleteOwnedLine(owner: CartOwner, id: string): Promise<boolean> {
  const { count } = await prisma.cartItem.deleteMany({ where: { id, cart: owner } });
  return count > 0;
}

export async function deleteCart(db: Client, id: string): Promise<void> {
  await db.cart.delete({ where: { id } });
}

/** Deletes the owner's cart with its lines, if they have one. */
export async function deleteCartOf(owner: CartOwner): Promise<void> {
  await prisma.cart.deleteMany({ where: owner });
}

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
      stock: true,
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

import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors/app-error';
import type { Locale } from '@/lib/localized';
import { readCartForCheckout } from '@/modules/cart/cart.service';
import type { CartOwner } from '@/modules/cart/cart.service';
import { createOrder } from '@/modules/orders/orders.service';
import type { CreatedOrder, OrderDraft, OrderLineDraft } from '@/modules/orders/orders.service';
import { takeStock } from '@/modules/products/products.stock.service';
import { quoteShipping } from '@/modules/shipping/shipping.service';

import { toOrderLine } from './checkout.mapper';
import type { CheckoutContact, CheckoutShipping } from './checkout.schemas';

export type PlaceOrderInput = {
  owner: CartOwner;
  /** The signed-in customer, or null for a guest. */
  userId: string | null;
  locale: Locale;
  contact: CheckoutContact;
  /** Required when the cart has a physical item; ignored otherwise. */
  shipping: CheckoutShipping | null;
  /** The request's Idempotency-Key, saved on the order; null when placed some other way. */
  idempotencyKey: string | null;
};

export type PlacedOrder = CreatedOrder & { lines: OrderLineDraft[] };

type Cart = Awaited<ReturnType<typeof readCartForCheckout>>['cart'];

/** Checkout needs a cart whose every line can be bought as it is. */
function assertReady(cart: Cart): void {
  if (cart.items.length === 0) throw new AppError('CART_EMPTY', 409, 'The cart is empty');
  if (!cart.canCheckout) {
    const lines = cart.items
      .filter((line) => line.issue !== null)
      .map((line) => ({ id: line.id, issue: line.issue }));
    throw new AppError('CART_NOT_READY', 409, 'Some lines cannot be bought', { lines });
  }
}

/** What the order ships with: the address, and the picked service at today's price. */
async function shippingFor(cart: Cart, input: PlaceOrderInput): Promise<OrderDraft['shipping']> {
  if (!cart.hasPhysical) return null;
  const { shipping } = input;
  if (!shipping) {
    throw new AppError('VALIDATION_ERROR', 400, 'Shipping is required', [
      { path: 'body.shipping', message: 'Required when the cart has a physical item' },
    ]);
  }
  const { destination, courier, service } = shipping;
  const cost = await quoteShipping({ destination, weightG: cart.weightG }, { courier, service });
  if (cost === null) {
    throw new AppError('SHIPPING_RATE_CHANGED', 409, 'Pick a shipping service again');
  }
  return {
    address: {
      recipient: shipping.recipient,
      phone: shipping.phone,
      line: shipping.line,
      province: destination.province,
      city: destination.city,
      district: destination.district,
      subdistrict: destination.subdistrict,
      postalCode: destination.postalCode,
      rajaongkirDestinationId: destination.id,
    },
    courier,
    service,
    cost,
  };
}

/**
 * Turns the cart into an order waiting for payment (CHK-1–3): checks every line can be bought,
 * prices the picked shipping service, then in one transaction saves the order with prices as they
 * are now and takes the stock. OUT_OF_STOCK when another order took it first.
 */
export async function placeOrder(input: PlaceOrderInput): Promise<PlacedOrder> {
  const { cart } = await readCartForCheckout(input.owner, input.locale);
  assertReady(cart);
  // Priced before the transaction, which shouldn't wait on the shipping provider.
  const shipping = await shippingFor(cart, input);

  return prisma.$transaction(async (tx) => {
    const current = await readCartForCheckout(input.owner, input.locale, tx);
    assertReady(current.cart);
    if (current.cart.weightG !== cart.weightG || current.cart.hasPhysical !== cart.hasPhysical) {
      throw new AppError('CART_CHANGED', 409, 'The cart changed during checkout');
    }
    const lines = current.rows.map(toOrderLine);
    const order = await createOrder(tx, {
      userId: input.userId,
      idempotencyKey: input.idempotencyKey,
      contact: input.contact,
      locale: input.locale,
      lines,
      shipping,
    });
    await takeStock(
      tx,
      current.rows
        .filter((row) => row.variant.product.type === 'physical')
        .map((row) => ({
          variantId: row.variant.id,
          poolId: row.variant.stockPool.id,
          quantity: row.quantity,
        })),
      { actorId: input.userId, orderNumber: order.number },
    );
    return { ...order, lines };
  });
}

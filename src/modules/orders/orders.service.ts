import type { Prisma } from '@/generated/prisma/client';
import type { Transaction } from '@/lib/db';
import type { Locale } from '@/lib/localized';

import { RESERVATION_MINUTES } from './orders.constants';
import { nextOrderNumber, orderNumberPrefix } from './orders.numbers';
import {
  findLastOrderNumber,
  findOrderByIdempotencyKey,
  insertOrder,
  insertPayment,
  insertReservations,
  lockOrderNumbering,
} from './orders.repository';
import type { OrderWithLatestPayment } from './orders.repository';

export type { OrderWithLatestPayment };

/** A line as the order keeps it: what was bought, copied so catalog edits never change it. */
export type OrderLineDraft = {
  productId: string;
  variantId: string;
  type: 'physical' | 'digital';
  name: { id: string; en: string };
  options: { name: { id: string; en: string }; value: { id: string; en: string } }[];
  sku: string;
  price: bigint;
  weightG: number | null;
  quantity: number;
};

export type ShippingAddressSnapshot = {
  recipient: string;
  phone: string;
  line: string;
  province: string;
  city: string;
  district: string;
  subdistrict: string | null;
  postalCode: string;
  rajaongkirDestinationId: number;
};

export type OrderDraft = {
  userId: string | null;
  /** The checkout request's Idempotency-Key. */
  idempotencyKey: string | null;
  contact: { email: string; name: string; phone: string };
  locale: Locale;
  lines: OrderLineDraft[];
  shipping: {
    address: ShippingAddressSnapshot;
    courier: string;
    service: string;
    cost: bigint;
  } | null;
};

export type CreatedOrder = {
  id: string;
  number: string;
  subtotal: bigint;
  shippingCost: bigint;
  total: bigint;
  reservedUntil: Date;
};

function orderItem(line: OrderLineDraft): Prisma.OrderItemCreateWithoutOrderInput {
  return {
    product: { connect: { id: line.productId } },
    variant: { connect: { id: line.variantId } },
    type: line.type,
    nameSnapshot: line.name,
    optionsSnapshot: line.options,
    skuSnapshot: line.sku,
    priceSnapshot: line.price,
    weightGSnapshot: line.weightG,
    quantity: line.quantity,
  };
}

/**
 * Saves a new order as pending_payment with its lines, and holds its physical lines' stock for
 * 30 minutes (CHK-3). Runs in the caller's transaction, which also takes the stock.
 */
export async function createOrder(
  tx: Transaction,
  draft: OrderDraft,
  now = new Date(),
): Promise<CreatedOrder> {
  await lockOrderNumbering(tx);
  const prefix = orderNumberPrefix(now);
  const number = nextOrderNumber(prefix, await findLastOrderNumber(tx, prefix));
  const subtotal = draft.lines.reduce((sum, line) => sum + line.price * BigInt(line.quantity), 0n);
  const shippingCost = draft.shipping?.cost ?? 0n;
  const order = await insertOrder(tx, {
    number,
    userId: draft.userId,
    idempotencyKey: draft.idempotencyKey,
    ...draft.contact,
    locale: draft.locale,
    subtotal,
    shippingCost,
    total: subtotal + shippingCost,
    shippingAddress: draft.shipping?.address,
    courier: draft.shipping?.courier ?? null,
    courierService: draft.shipping?.service ?? null,
    items: { create: draft.lines.map(orderItem) },
  });
  const reservedUntil = new Date(now.getTime() + RESERVATION_MINUTES * 60_000);
  await insertReservations(
    tx,
    draft.lines
      .filter((line) => line.type === 'physical')
      .map((line) => ({
        orderId: order.id,
        variantId: line.variantId,
        quantity: line.quantity,
        expiresAt: reservedUntil,
      })),
  );
  return { ...order, subtotal, shippingCost, total: subtotal + shippingCost, reservedUntil };
}

/** The order a checkout with this Idempotency-Key created, with its latest payment. */
export async function findOrderForIdempotencyKey(
  key: string,
): Promise<OrderWithLatestPayment | null> {
  return findOrderByIdempotencyKey(key);
}

/** Records the payment started for an order at its provider. */
export async function recordPayment(payment: {
  orderId: string;
  provider: 'xendit' | 'fake';
  providerRef: string;
  amount: bigint;
  checkoutUrl: string;
  expiresAt: Date;
}): Promise<void> {
  await insertPayment(payment);
}

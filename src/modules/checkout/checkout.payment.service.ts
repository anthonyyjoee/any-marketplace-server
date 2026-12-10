import { env } from '@/config/env';
import { uniqueViolationIndex } from '@/lib/db-errors';
import { AppError } from '@/lib/errors/app-error';
import { logger } from '@/lib/logger';
import { toApiAmount } from '@/lib/money';
import { emptyCart } from '@/modules/cart/cart.service';
import { queueOrderEmail } from '@/modules/emails/emails.service';
import { cancelUnpaidOrder } from '@/modules/orders/orders.cancel.service';
import { findOrderForIdempotencyKey, recordPayment } from '@/modules/orders/orders.service';
import type { OrderWithLatestPayment } from '@/modules/orders/orders.service';
import { orderStatusToken } from '@/modules/orders/orders.status-token';
import { getPayments } from '@/providers/payment/payment';
import { PaymentProviderError } from '@/providers/payment/payment.provider';
import type { CreatedPayment } from '@/providers/payment/payment.provider';

import type { CheckoutResult } from './checkout.schemas';
import { placeOrder } from './checkout.service';
import type { PlaceOrderInput, PlacedOrder } from './checkout.service';

export type CheckoutInput = PlaceOrderInput & {
  idempotencyKey: string;
  /** A page of the store; the order number is added as `order`, its status token as `token`. */
  returnUrl: string;
};

/** Seconds before an invoice could expire before its reservation: at least a minute. */
const MIN_PAYMENT_SECONDS = 60;

/** The return page must be the store's own, so checkout can't send customers elsewhere. */
export function storeReturnUrl(returnUrl: string, orderNumber: string): string {
  const url = new URL(returnUrl);
  const origins = new Set(env.CORS_ORIGINS.map((origin) => new URL(origin).origin));
  if (!origins.has(url.origin)) {
    throw new AppError('VALIDATION_ERROR', 400, 'Invalid return URL', [
      { path: 'body.returnUrl', message: 'Use a page of the store' },
    ]);
  }
  url.searchParams.set('order', orderNumber);
  url.searchParams.set('token', orderStatusToken(orderNumber));
  return url.toString();
}

function lineName(line: PlacedOrder['lines'][number], locale: 'id' | 'en'): string {
  const options = line.options.map((option) => option.value[locale]).join(', ');
  return options ? `${line.name[locale]} (${options})` : line.name[locale];
}

/** Starts the payment on the provider's hosted page, expiring with the order's reservation. */
async function startPayment(order: PlacedOrder, input: CheckoutInput): Promise<CreatedPayment> {
  const payments = getPayments();
  const secondsLeft = Math.floor((order.reservedUntil.getTime() - Date.now()) / 1000);
  const payment = await payments.createPayment({
    orderNumber: order.number,
    amount: order.total,
    description: `${input.locale === 'id' ? 'Pesanan' : 'Order'} ${order.number}`,
    customer: input.contact,
    items: order.lines.map((line) => ({
      name: lineName(line, input.locale),
      quantity: line.quantity,
      price: line.price,
    })),
    shippingCost: order.shippingCost,
    expiresInSeconds: Math.max(secondsLeft, MIN_PAYMENT_SECONDS),
    returnUrl: storeReturnUrl(input.returnUrl, order.number),
    locale: input.locale,
  });
  await recordPayment({
    orderId: order.id,
    provider: payments.name,
    providerRef: payment.providerRef,
    amount: order.total,
    checkoutUrl: payment.checkoutUrl,
    expiresAt: payment.expiresAt,
  });
  return payment;
}

/** A repeated submit gets the order the first one created, if it's the same customer's. */
function replay(order: OrderWithLatestPayment, input: CheckoutInput): CheckoutResult {
  const sameCustomer =
    order.userId === input.userId &&
    order.email.toLowerCase() === input.contact.email.toLowerCase();
  if (!sameCustomer) {
    throw new AppError(
      'IDEMPOTENCY_KEY_REUSED',
      409,
      'This Idempotency-Key belongs to another checkout',
    );
  }
  const [payment] = order.payments;
  return {
    orderNumber: order.number,
    statusToken: orderStatusToken(order.number),
    status: order.status,
    total: toApiAmount(order.total),
    checkoutUrl: payment?.checkoutUrl ?? null,
    expiresAt: payment?.expiresAt?.toISOString() ?? null,
  };
}

/** The order is placed either way: a queue failure only costs the reminder email. */
async function queueReceivedEmail(order: PlacedOrder): Promise<void> {
  try {
    await queueOrderEmail('order.received', order.id);
  } catch (error) {
    logger.error({ err: error, order: order.number }, 'order received email not queued');
  }
}

async function placeOnce(input: CheckoutInput): Promise<PlacedOrder> {
  try {
    return await placeOrder(input);
  } catch (error) {
    if (uniqueViolationIndex(error) !== 'orders_idempotency_key_key') throw error;
    throw new AppError('CHECKOUT_IN_PROGRESS', 409, 'This checkout is already being placed');
  }
}

/**
 * Places the order and starts its payment (CHK-3); the customer pays on the provider's page. The
 * same Idempotency-Key returns the same order instead of a second one. When the payment can't be
 * started, the order is cancelled, its stock goes back and the cart stays as it was.
 */
export async function submitCheckout(
  input: CheckoutInput,
): Promise<{ result: CheckoutResult; isNew: boolean }> {
  const existing = await findOrderForIdempotencyKey(input.idempotencyKey);
  if (existing) return { result: replay(existing, input), isNew: false };

  const order = await placeOnce(input);
  let payment: CreatedPayment;
  try {
    payment = await startPayment(order, input);
  } catch (error) {
    await cancelUnpaidOrder(order.id, input.userId);
    if (!(error instanceof PaymentProviderError)) throw error;
    logger.error({ err: error, order: order.number }, 'payment could not be started');
    throw new AppError('PAYMENT_PROVIDER_ERROR', 502, 'The payment could not be started');
  }
  await emptyCart(input.owner);
  await queueReceivedEmail(order);
  return {
    isNew: true,
    result: {
      orderNumber: order.number,
      statusToken: orderStatusToken(order.number),
      status: 'pending_payment',
      total: toApiAmount(order.total),
      checkoutUrl: payment.checkoutUrl,
      expiresAt: payment.expiresAt.toISOString(),
    },
  };
}

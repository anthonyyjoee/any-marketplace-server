import type { Request, Response } from 'express';

import { AppError } from '@/lib/errors/app-error';
import { ok } from '@/lib/respond';
import type { ValidatedRequest } from '@/lib/validate';
import { cartOwner } from '@/modules/cart/cart.cookie';

import { submitCheckout } from './checkout.payment.service';
import { idempotencyKey } from './checkout.schemas';
import type { checkoutBody, checkoutQuery } from './checkout.schemas';

type SubmitRequest = ValidatedRequest<{ query: typeof checkoutQuery; body: typeof checkoutBody }>;

function idempotencyKeyOf(req: Request): string {
  const parsed = idempotencyKey.safeParse(req.get('idempotency-key'));
  if (parsed.success) return parsed.data;
  throw new AppError('VALIDATION_ERROR', 400, 'Invalid request', [
    { path: 'headers.idempotency-key', message: parsed.error.issues[0]?.message ?? 'Required' },
  ]);
}

export async function submit(req: Request, res: Response): Promise<void> {
  const { query, body } = req as unknown as SubmitRequest;
  const key = idempotencyKeyOf(req);
  const owner = cartOwner(req);
  if (!owner) throw new AppError('CART_EMPTY', 409, 'The cart is empty');
  const { result, isNew } = await submitCheckout({
    owner,
    userId: req.user?.id ?? null,
    locale: query.locale,
    contact: body.contact,
    shipping: body.shipping,
    returnUrl: body.returnUrl,
    idempotencyKey: key,
  });
  ok(res, result, isNew ? 201 : 200);
}

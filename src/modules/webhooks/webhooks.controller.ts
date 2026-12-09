import type { Request, Response } from 'express';

import { ok } from '@/lib/respond';

import { receivePaymentCallback } from './webhooks.service';

export async function xenditCallback(req: Request, res: Response): Promise<void> {
  const outcome = await receivePaymentCallback('xendit', {
    headers: req.headers,
    body: req.body as unknown,
  });
  ok(res, { received: true, duplicate: outcome === 'duplicate' });
}

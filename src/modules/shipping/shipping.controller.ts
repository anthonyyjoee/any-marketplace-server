import type { Request, Response } from 'express';

import { ok } from '@/lib/respond';
import type { ValidatedRequest } from '@/lib/validate';

import type { destinationsQuery, ratesBody } from './shipping.schemas';
import { getShippingRates, searchDestinations } from './shipping.service';

type DestinationsRequest = ValidatedRequest<{ query: typeof destinationsQuery }>;
type RatesRequest = ValidatedRequest<{ body: typeof ratesBody }>;

export async function destinations(req: Request, res: Response): Promise<void> {
  const { query } = req as unknown as DestinationsRequest;
  ok(res, await searchDestinations(query.q));
}

export async function rates(req: Request, res: Response): Promise<void> {
  const { body } = req as unknown as RatesRequest;
  ok(res, await getShippingRates(body));
}

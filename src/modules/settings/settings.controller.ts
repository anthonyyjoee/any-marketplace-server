import type { Request, Response } from 'express';

import { ok } from '@/lib/respond';
import type { ValidatedRequest } from '@/lib/validate';

import type { saveShippingSettingsBody } from './settings.schemas';
import { getShippingSettingsForAdmin, saveShippingSettings } from './settings.service';

type SaveShippingRequest = ValidatedRequest<{ body: typeof saveShippingSettingsBody }>;

export async function getShipping(_req: Request, res: Response): Promise<void> {
  ok(res, await getShippingSettingsForAdmin());
}

export async function saveShipping(req: Request, res: Response): Promise<void> {
  const { body } = req as unknown as SaveShippingRequest;
  ok(res, await saveShippingSettings(body));
}

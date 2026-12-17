import type { Request, Response } from 'express';

import { ok } from '@/lib/respond';
import type { ValidatedRequest } from '@/lib/validate';

import type { saveShippingSettingsBody, saveStoreSettingsBody } from './settings.schemas';
import {
  getShippingSettingsForAdmin,
  getStore as getStoreProfile,
  getStoreSettingsForAdmin,
  saveShippingSettings,
  saveStoreSettings,
} from './settings.service';

type SaveShippingRequest = ValidatedRequest<{ body: typeof saveShippingSettingsBody }>;
type SaveStoreRequest = ValidatedRequest<{ body: typeof saveStoreSettingsBody }>;

export async function getShipping(_req: Request, res: Response): Promise<void> {
  ok(res, await getShippingSettingsForAdmin());
}

export async function saveShipping(req: Request, res: Response): Promise<void> {
  const { body } = req as unknown as SaveShippingRequest;
  ok(res, await saveShippingSettings(body));
}

export async function getStore(_req: Request, res: Response): Promise<void> {
  ok(res, await getStoreSettingsForAdmin());
}

export async function saveStore(req: Request, res: Response): Promise<void> {
  const { body } = req as unknown as SaveStoreRequest;
  ok(res, await saveStoreSettings(body));
}

export async function getPublicStore(_req: Request, res: Response): Promise<void> {
  ok(res, await getStoreProfile());
}

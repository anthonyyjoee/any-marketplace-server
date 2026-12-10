import { Router } from 'express';

import { requireAdmin } from '@/lib/auth/middleware';
import { validate } from '@/lib/validate';

import { getShipping, getStore, saveShipping, saveStore } from './settings.controller';
import { saveShippingSettingsBody, saveStoreSettingsBody } from './settings.schemas';

/** `/api/v1/admin/settings`: store settings (ADM-6). */
export const adminSettingsRouter = Router();

adminSettingsRouter.use(requireAdmin);
adminSettingsRouter.get('/shipping', getShipping);
adminSettingsRouter.put('/shipping', validate({ body: saveShippingSettingsBody }), saveShipping);
adminSettingsRouter.get('/store', getStore);
adminSettingsRouter.put('/store', validate({ body: saveStoreSettingsBody }), saveStore);

import { Router } from 'express';

import { requireAdmin } from '@/lib/auth/middleware';
import { validate } from '@/lib/validate';

import { get, getPublic, save } from './content.controller';
import { contentKeyParams, publicContentQuery, saveContentBody } from './content.schemas';

/** `/api/v1/content`: page content for the store, in one language (LP-1). */
export const contentRouter = Router();

contentRouter.get(
  '/:key',
  validate({ params: contentKeyParams, query: publicContentQuery }),
  getPublic,
);

/** `/api/v1/admin/content`: page content in both languages (LP-2). */
export const adminContentRouter = Router();

adminContentRouter.use(requireAdmin);
adminContentRouter.get('/:key', validate({ params: contentKeyParams }), get);
adminContentRouter.put(
  '/:key',
  validate({ params: contentKeyParams, body: saveContentBody }),
  save,
);

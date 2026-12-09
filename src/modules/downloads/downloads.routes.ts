import { Router } from 'express';

import { validate } from '@/lib/validate';

import { download, probe } from './downloads.controller';
import { downloadParams } from './downloads.schemas';

/** `/api/v1/downloads`: the download links customers get for files they bought (DIG-2). */
export const downloadsRouter = Router();

downloadsRouter.head('/:token', probe);
downloadsRouter.get('/:token', validate({ params: downloadParams }), download);

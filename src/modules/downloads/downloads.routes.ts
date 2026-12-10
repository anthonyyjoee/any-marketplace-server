import { Router } from 'express';

import { requireAuth } from '@/lib/auth/middleware';
import { validate } from '@/lib/validate';

import { download, probe } from './downloads.controller';
import { listMine } from './downloads.library.controller';
import { libraryQuery } from './downloads.library.schemas';
import { downloadParams } from './downloads.schemas';

/** `/api/v1/downloads`: the download links customers get for files they bought (DIG-2). */
export const downloadsRouter = Router();

downloadsRouter.head('/:token', probe);
downloadsRouter.get('/:token', validate({ params: downloadParams }), download);

/** `/api/v1/me/library`: the signed-in customer's digital purchases. */
export const myLibraryRouter = Router();

myLibraryRouter.get('/', requireAuth, validate({ query: libraryQuery }), listMine);

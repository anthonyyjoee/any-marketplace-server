import { Router } from 'express';

import { requireAdmin } from '@/lib/auth/middleware';
import { receiveFile } from '@/lib/upload';
import { validate } from '@/lib/validate';

import { MAX_DIGITAL_FILE_BYTES } from './uploads.constants';
import { upload } from './uploads.controller';
import { uploadBody } from './uploads.schemas';

/** `/api/v1/admin/uploads`: images and digital files for products and pages. */
export const adminUploadsRouter = Router();

adminUploadsRouter.post(
  '/',
  requireAdmin,
  receiveFile('file', MAX_DIGITAL_FILE_BYTES),
  validate({ body: uploadBody }),
  upload,
);

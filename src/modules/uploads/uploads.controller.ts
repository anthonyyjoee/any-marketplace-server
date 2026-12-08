import type { Request, Response } from 'express';

import { ok } from '@/lib/respond';
import { receivedFile } from '@/lib/upload';
import type { ValidatedRequest } from '@/lib/validate';

import type { uploadBody } from './uploads.schemas';
import { storeUpload } from './uploads.service';

type UploadRequest = ValidatedRequest<{ body: typeof uploadBody }>;

export async function upload(req: Request, res: Response): Promise<void> {
  const { body } = req as unknown as UploadRequest;
  const stored = await storeUpload(body.kind, receivedFile(req));
  ok(res, stored, 201);
}

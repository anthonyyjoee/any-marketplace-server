import type { Request, Response } from 'express';

import type { ValidatedRequest } from '@/lib/validate';

import type { downloadParams } from './downloads.schemas';
import { startDownload } from './downloads.service';

type DownloadRequest = ValidatedRequest<{ params: typeof downloadParams }>;

/** Sends the browser on to the file; the storage link is never cached or kept by a proxy. */
export async function download(req: Request, res: Response): Promise<void> {
  const { params } = req as unknown as DownloadRequest;
  const url = await startDownload(params.token);
  res.set('cache-control', 'no-store').redirect(302, url);
}

/**
 * Link checkers (mail scanners, chat previews) ask with HEAD; answering without a lookup keeps
 * them from using up a download. Express would otherwise run the GET handler for it.
 */
export function probe(_req: Request, res: Response): void {
  res.set('cache-control', 'no-store').status(204).end();
}

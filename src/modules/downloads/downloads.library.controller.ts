import type { Request, Response } from 'express';

import { signedInUser } from '@/lib/auth/middleware';
import { paginated } from '@/lib/respond';
import type { ValidatedRequest } from '@/lib/validate';

import type { libraryQuery } from './downloads.library.schemas';
import { listLibrary } from './downloads.library.service';

type ListRequest = ValidatedRequest<{ query: typeof libraryQuery }>;

export async function listMine(req: Request, res: Response): Promise<void> {
  const { query } = req as unknown as ListRequest;
  const { rows, meta } = await listLibrary(signedInUser(req).id, query);
  paginated(res, rows, meta);
}

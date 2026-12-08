import type { Request, Response } from 'express';

import { ok } from '@/lib/respond';
import type { ValidatedRequest } from '@/lib/validate';

import type { contentKeyParams, publicContentQuery, saveContentBody } from './content.schemas';
import { getContentForEditing, getPageContent, savePageContent } from './content.service';

type PublicRequest = ValidatedRequest<{
  params: typeof contentKeyParams;
  query: typeof publicContentQuery;
}>;
type KeyRequest = ValidatedRequest<{ params: typeof contentKeyParams }>;
type SaveRequest = ValidatedRequest<{
  params: typeof contentKeyParams;
  body: typeof saveContentBody;
}>;

export async function getPublic(req: Request, res: Response): Promise<void> {
  const { params, query } = req as unknown as PublicRequest;
  ok(res, await getPageContent(params.key, query.locale));
}

export async function get(req: Request, res: Response): Promise<void> {
  const { params } = req as unknown as KeyRequest;
  ok(res, await getContentForEditing(params.key));
}

export async function save(req: Request, res: Response): Promise<void> {
  const { params, body } = req as unknown as SaveRequest;
  ok(res, await savePageContent(params.key, body));
}

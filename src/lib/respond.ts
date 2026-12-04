import type { Response } from 'express';

import type { PageMeta } from '@/lib/pagination';

/** Sends `{ data }` (see the API contract). */
export function ok(res: Response, data: unknown, status = 200): void {
  res.status(status).json({ data });
}

/** Sends a list page as `{ data, meta }`. */
export function paginated(res: Response, items: unknown[], meta: PageMeta): void {
  res.status(200).json({ data: items, meta });
}

/** 204 for deletes and actions with nothing to return. */
export function noContent(res: Response): void {
  res.status(204).end();
}

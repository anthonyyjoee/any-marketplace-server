import type { Request, Response } from 'express';

import { ok } from '@/lib/respond';

import { getDashboardStats } from './stats.service';

export async function get(_req: Request, res: Response): Promise<void> {
  ok(res, await getDashboardStats());
}

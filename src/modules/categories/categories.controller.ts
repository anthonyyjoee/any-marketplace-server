import type { Request, Response } from 'express';

import { noContent, ok } from '@/lib/respond';
import type { ValidatedRequest } from '@/lib/validate';

import { toAdminCategory, toPublicCategory } from './categories.mapper';
import type {
  categoryIdParams,
  createCategoryBody,
  publicCategoriesQuery,
  reorderCategoriesBody,
  updateCategoryBody,
} from './categories.schemas';
import {
  createCategory,
  deleteCategory,
  getCategory,
  listCategories,
  listPublicCategories,
  reorderCategories,
  updateCategory,
} from './categories.service';

type IdRequest = ValidatedRequest<{ params: typeof categoryIdParams }>;
type CreateRequest = ValidatedRequest<{ body: typeof createCategoryBody }>;
type UpdateRequest = ValidatedRequest<{
  params: typeof categoryIdParams;
  body: typeof updateCategoryBody;
}>;
type ReorderRequest = ValidatedRequest<{ body: typeof reorderCategoriesBody }>;
type PublicListRequest = ValidatedRequest<{ query: typeof publicCategoriesQuery }>;

export async function list(_req: Request, res: Response): Promise<void> {
  const categories = await listCategories();
  ok(res, categories.map(toAdminCategory));
}

export async function get(req: Request, res: Response): Promise<void> {
  const { params } = req as unknown as IdRequest;
  ok(res, toAdminCategory(await getCategory(params.id)));
}

export async function create(req: Request, res: Response): Promise<void> {
  const { body } = req as unknown as CreateRequest;
  ok(res, toAdminCategory(await createCategory(body)), 201);
}

export async function update(req: Request, res: Response): Promise<void> {
  const { params, body } = req as unknown as UpdateRequest;
  ok(res, toAdminCategory(await updateCategory(params.id, body)));
}

export async function remove(req: Request, res: Response): Promise<void> {
  const { params } = req as unknown as IdRequest;
  await deleteCategory(params.id);
  noContent(res);
}

export async function reorder(req: Request, res: Response): Promise<void> {
  const { body } = req as unknown as ReorderRequest;
  const categories = await reorderCategories(body);
  ok(res, categories.map(toAdminCategory));
}

export async function listPublic(req: Request, res: Response): Promise<void> {
  const { query } = req as unknown as PublicListRequest;
  const categories = await listPublicCategories();
  ok(
    res,
    categories.map((category) => toPublicCategory(category, query.locale)),
  );
}

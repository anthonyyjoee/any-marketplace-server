import type { Request, Response } from 'express';

import { ok, paginated } from '@/lib/respond';
import type { ValidatedRequest } from '@/lib/validate';

import { toAdminProduct, toAdminProductListItem } from './products.mapper';
import type {
  createProductBody,
  listProductsQuery,
  productIdParams,
  updateProductBody,
} from './products.schemas';
import { createProduct, getProduct, listProducts, updateProduct } from './products.service';
import type { setOptionsBody, updateVariantBody, variantParams } from './products.variants.schemas';
import { setProductOptions, updateVariant } from './products.variants.service';

type ListRequest = ValidatedRequest<{ query: typeof listProductsQuery }>;
type IdRequest = ValidatedRequest<{ params: typeof productIdParams }>;
type CreateRequest = ValidatedRequest<{ body: typeof createProductBody }>;
type UpdateRequest = ValidatedRequest<{
  params: typeof productIdParams;
  body: typeof updateProductBody;
}>;
type OptionsRequest = ValidatedRequest<{
  params: typeof productIdParams;
  body: typeof setOptionsBody;
}>;
type VariantRequest = ValidatedRequest<{
  params: typeof variantParams;
  body: typeof updateVariantBody;
}>;

export async function list(req: Request, res: Response): Promise<void> {
  const { query } = req as unknown as ListRequest;
  const { rows, meta } = await listProducts(query);
  paginated(res, rows.map(toAdminProductListItem), meta);
}

export async function get(req: Request, res: Response): Promise<void> {
  const { params } = req as unknown as IdRequest;
  ok(res, toAdminProduct(await getProduct(params.id)));
}

export async function create(req: Request, res: Response): Promise<void> {
  const { body } = req as unknown as CreateRequest;
  ok(res, toAdminProduct(await createProduct(body)), 201);
}

export async function update(req: Request, res: Response): Promise<void> {
  const { params, body } = req as unknown as UpdateRequest;
  ok(res, toAdminProduct(await updateProduct(params.id, body)));
}

export async function putOptions(req: Request, res: Response): Promise<void> {
  const { params, body } = req as unknown as OptionsRequest;
  ok(res, toAdminProduct(await setProductOptions(params.id, body)));
}

export async function patchVariant(req: Request, res: Response): Promise<void> {
  const { params, body } = req as unknown as VariantRequest;
  ok(res, toAdminProduct(await updateVariant(params.id, params.variantId, body)));
}

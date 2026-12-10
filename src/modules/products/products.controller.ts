import type { Request, Response } from 'express';

import { signedInUser } from '@/lib/auth/middleware';
import { noContent, ok, paginated } from '@/lib/respond';
import type { ValidatedRequest } from '@/lib/validate';

import type { saveVariantsBody } from './products.bulk.schemas';
import { saveVariants } from './products.bulk.service';
import type { addFileBody, fileParams, importKeysBody } from './products.digital.schemas';
import { addDigitalFile, importLicenseKeys, removeDigitalFile } from './products.digital.service';
import type {
  addImageBody,
  imageParams,
  reorderImagesBody,
  updateImageBody,
} from './products.images.schemas';
import {
  addProductImage,
  removeProductImage,
  reorderProductImages,
  updateProductImage,
} from './products.images.service';
import type { setPriceBody, setStockBody } from './products.inventory.schemas';
import { setVariantPrice, setVariantStock } from './products.inventory.service';
import type { archiveProductsBody } from './products.lifecycle.schemas';
import { archiveProduct, archiveProducts, duplicateProduct } from './products.lifecycle.service';
import { toAdminProduct, toAdminProductListItem, toKeyPool } from './products.mapper';
import { toPublicProduct, toPublicProductListItem } from './products.public.mapper';
import type {
  publicProductParams,
  publicProductQuery,
  publicProductsQuery,
} from './products.public.schemas';
import { getStoreProduct, listStoreProducts } from './products.public.service';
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
type StoreListRequest = ValidatedRequest<{ query: typeof publicProductsQuery }>;
type StoreProductRequest = ValidatedRequest<{
  params: typeof publicProductParams;
  query: typeof publicProductQuery;
}>;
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
type SaveVariantsRequest = ValidatedRequest<{
  params: typeof productIdParams;
  body: typeof saveVariantsBody;
}>;
type VariantRequest = ValidatedRequest<{
  params: typeof variantParams;
  body: typeof updateVariantBody;
}>;
type AddImageRequest = ValidatedRequest<{
  params: typeof productIdParams;
  body: typeof addImageBody;
}>;
type ReorderImagesRequest = ValidatedRequest<{
  params: typeof productIdParams;
  body: typeof reorderImagesBody;
}>;
type ImageRequest = ValidatedRequest<{ params: typeof imageParams }>;
type AddFileRequest = ValidatedRequest<{
  params: typeof productIdParams;
  body: typeof addFileBody;
}>;
type FileRequest = ValidatedRequest<{ params: typeof fileParams }>;
type ImportKeysRequest = ValidatedRequest<{
  params: typeof productIdParams;
  body: typeof importKeysBody;
}>;
type PriceRequest = ValidatedRequest<{ params: typeof variantParams; body: typeof setPriceBody }>;
type StockRequest = ValidatedRequest<{ params: typeof variantParams; body: typeof setStockBody }>;
type UpdateImageRequest = ValidatedRequest<{
  params: typeof imageParams;
  body: typeof updateImageBody;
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

export async function putVariants(req: Request, res: Response): Promise<void> {
  const { params, body } = req as unknown as SaveVariantsRequest;
  ok(res, toAdminProduct(await saveVariants(params.id, body, signedInUser(req).id)));
}

export async function patchVariant(req: Request, res: Response): Promise<void> {
  const { params, body } = req as unknown as VariantRequest;
  ok(res, toAdminProduct(await updateVariant(params.id, params.variantId, body)));
}

export async function addImage(req: Request, res: Response): Promise<void> {
  const { params, body } = req as unknown as AddImageRequest;
  ok(res, toAdminProduct(await addProductImage(params.id, body)), 201);
}

export async function reorderImages(req: Request, res: Response): Promise<void> {
  const { params, body } = req as unknown as ReorderImagesRequest;
  ok(res, toAdminProduct(await reorderProductImages(params.id, body)));
}

export async function updateImage(req: Request, res: Response): Promise<void> {
  const { params, body } = req as unknown as UpdateImageRequest;
  ok(res, toAdminProduct(await updateProductImage(params.id, params.imageId, body)));
}

export async function removeImage(req: Request, res: Response): Promise<void> {
  const { params } = req as unknown as ImageRequest;
  await removeProductImage(params.id, params.imageId);
  noContent(res);
}

export async function putPrice(req: Request, res: Response): Promise<void> {
  const { params, body } = req as unknown as PriceRequest;
  const ref = { productId: params.id, variantId: params.variantId };
  ok(res, toAdminProduct(await setVariantPrice(ref, body, signedInUser(req).id)));
}

export async function putStock(req: Request, res: Response): Promise<void> {
  const { params, body } = req as unknown as StockRequest;
  const ref = { productId: params.id, variantId: params.variantId };
  ok(res, toAdminProduct(await setVariantStock(ref, body, signedInUser(req).id)));
}

export async function addFile(req: Request, res: Response): Promise<void> {
  const { params, body } = req as unknown as AddFileRequest;
  ok(res, toAdminProduct(await addDigitalFile(params.id, body)), 201);
}

export async function removeFile(req: Request, res: Response): Promise<void> {
  const { params } = req as unknown as FileRequest;
  await removeDigitalFile(params.id, params.fileId);
  noContent(res);
}

export async function importKeys(req: Request, res: Response): Promise<void> {
  const { params, body } = req as unknown as ImportKeysRequest;
  const { added, skipped, available } = await importLicenseKeys(params.id, body);
  ok(res, { added, skipped, ...toKeyPool(available) }, 201);
}

export async function archive(req: Request, res: Response): Promise<void> {
  const { params } = req as unknown as IdRequest;
  ok(res, toAdminProduct(await archiveProduct(params.id)));
}

export async function duplicate(req: Request, res: Response): Promise<void> {
  const { params } = req as unknown as IdRequest;
  ok(res, toAdminProduct(await duplicateProduct(params.id)), 201);
}

export async function listStore(req: Request, res: Response): Promise<void> {
  const { query } = req as unknown as StoreListRequest;
  const { rows, meta } = await listStoreProducts(query);
  paginated(
    res,
    rows.map((row) => toPublicProductListItem(row, query.locale)),
    meta,
  );
}

export async function getStore(req: Request, res: Response): Promise<void> {
  const { params, query } = req as unknown as StoreProductRequest;
  ok(res, toPublicProduct(await getStoreProduct(params.slug, query.locale), query.locale));
}

type ArchiveManyRequest = ValidatedRequest<{ body: typeof archiveProductsBody }>;

export async function archiveMany(req: Request, res: Response): Promise<void> {
  const { body } = req as unknown as ArchiveManyRequest;
  ok(res, { results: await archiveProducts(body.ids) });
}

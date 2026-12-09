import { AppError } from '@/lib/errors/app-error';
import { productTags, revalidateStore } from '@/lib/revalidate';
import { uploadedImageUrl } from '@/modules/uploads/uploads.service';

import { MAX_IMAGES } from './products.constants';
import {
  deleteImageById,
  insertImage,
  setImageOrder,
  updateImageById,
} from './products.images.repository';
import type {
  AddImageInput,
  ReorderImagesInput,
  UpdateImageInput,
} from './products.images.schemas';
import type { ProductDetail } from './products.repository';
import { invalid } from './products.rules';
import { getProduct } from './products.service';
import { hasOptionValue } from './products.variants';
import type { ProductOption } from './products.variants';

/** Throws NOT_FOUND unless the image belongs to the product. */
function assertHasImage(product: ProductDetail, imageId: string): void {
  if (!product.images.some(({ id }) => id === imageId)) {
    throw new AppError('NOT_FOUND', 404, 'Image not found');
  }
}

/** Adds an uploaded image after the others; at most MAX_IMAGES, each once. */
export async function addProductImage(
  productId: string,
  input: AddImageInput,
): Promise<ProductDetail> {
  const product = await getProduct(productId);
  if (product.images.length >= MAX_IMAGES) {
    throw invalid('body.uploadId', `A product has at most ${MAX_IMAGES} images`);
  }
  const url = uploadedImageUrl(input.uploadId);
  if (product.images.some((image) => image.url === url)) {
    throw invalid('body.uploadId', 'The product already has this image');
  }
  const sort = Math.max(-1, ...product.images.map((image) => image.sort)) + 1;
  const updated = await insertImage(productId, {
    url,
    altId: input.alt.id,
    altEn: input.alt.en,
    sort,
  });
  void revalidateStore(productTags(productId));
  return updated;
}

export async function updateProductImage(
  productId: string,
  imageId: string,
  input: UpdateImageInput,
): Promise<ProductDetail> {
  const product = await getProduct(productId);
  assertHasImage(product, imageId);
  const { alt, option } = input;
  if (option && !hasOptionValue(product.options as ProductOption[], option.key, option.value)) {
    throw invalid('body.option', 'Not a value of the product’s options');
  }
  const updated = await updateImageById(productId, imageId, {
    ...(alt && { altId: alt.id, altEn: alt.en }),
    ...(option !== undefined && {
      optionKey: option?.key ?? null,
      optionValue: option?.value ?? null,
    }),
  });
  void revalidateStore(productTags(productId));
  return updated;
}

/** Sets the order of a product's images; `ids` must list exactly those images. */
export async function reorderProductImages(
  productId: string,
  input: ReorderImagesInput,
): Promise<ProductDetail> {
  const product = await getProduct(productId);
  const current = new Set(product.images.map(({ id }) => id));
  const listed = new Set(input.ids);
  const isExact =
    listed.size === input.ids.length &&
    listed.size === current.size &&
    input.ids.every((id) => current.has(id));
  if (!isExact) throw invalid('body.ids', 'List every image of the product exactly once');
  const updated = await setImageOrder(productId, input.ids);
  void revalidateStore(productTags(productId));
  return updated;
}

/** Takes an image off the product. The files stay: another product may show the same image. */
export async function removeProductImage(productId: string, imageId: string): Promise<void> {
  assertHasImage(await getProduct(productId), imageId);
  await deleteImageById(imageId);
  void revalidateStore(productTags(productId));
}

import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';

import { productDetail } from './products.repository';
import type { ProductDetail } from './products.repository';

export function insertImage(
  productId: string,
  data: Prisma.ProductImageCreateWithoutProductInput,
): Promise<ProductDetail> {
  return prisma.product.update({
    where: { id: productId },
    data: { images: { create: data } },
    include: productDetail,
  });
}

export function updateImageById(
  productId: string,
  imageId: string,
  data: Prisma.ProductImageUpdateWithoutProductInput,
): Promise<ProductDetail> {
  return prisma.product.update({
    where: { id: productId },
    data: { images: { update: { where: { id: imageId }, data } } },
    include: productDetail,
  });
}

/** Sets `sort` to each image's position in the list, all or nothing. */
export function setImageOrder(productId: string, ids: string[]): Promise<ProductDetail> {
  return prisma.product.update({
    where: { id: productId },
    data: { images: { update: ids.map((id, sort) => ({ where: { id }, data: { sort } })) } },
    include: productDetail,
  });
}

export async function deleteImageById(imageId: string): Promise<void> {
  await prisma.productImage.delete({ where: { id: imageId } });
}

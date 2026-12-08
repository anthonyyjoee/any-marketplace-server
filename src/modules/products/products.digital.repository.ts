import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';

import { productDetail } from './products.repository';
import type { ProductDetail } from './products.repository';

export function insertDigitalFile(
  productId: string,
  data: Prisma.DigitalAssetCreateWithoutProductInput,
): Promise<ProductDetail> {
  return prisma.product.update({
    where: { id: productId },
    data: { digitalAssets: { create: data } },
    include: productDetail,
  });
}

export async function deleteDigitalFileById(id: string): Promise<void> {
  await prisma.digitalAsset.delete({ where: { id } });
}

/** Adds keys to the pool, skipping any already stored (same fingerprint); returns how many. */
export async function insertLicenseKeys(rows: Prisma.LicenseKeyCreateManyInput[]): Promise<number> {
  const { count } = await prisma.licenseKey.createMany({ data: rows, skipDuplicates: true });
  return count;
}

export function countAvailableKeys(productId: string): Promise<number> {
  return prisma.licenseKey.count({ where: { productId, orderItemId: null } });
}

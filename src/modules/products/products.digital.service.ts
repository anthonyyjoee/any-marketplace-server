import { encryptSecret, fingerprintSecret } from '@/lib/encryption';
import { AppError } from '@/lib/errors/app-error';
import { logger } from '@/lib/logger';
import { productTags, revalidateStore } from '@/lib/revalidate';
import { deleteUploadedFile, uploadedFileSize } from '@/modules/uploads/uploads.service';

import { MAX_DIGITAL_FILES } from './products.constants';
import {
  countAvailableKeys,
  deleteDigitalFileById,
  insertDigitalFile,
  insertLicenseKeys,
} from './products.digital.repository';
import type { AddFileInput, ImportKeysInput } from './products.digital.schemas';
import type { ProductDetail } from './products.repository';
import { invalid, withUniqueGuard } from './products.rules';
import { getProduct } from './products.service';

/** Adds an uploaded private file to a product delivered as a file (at most MAX_DIGITAL_FILES). */
export async function addDigitalFile(
  productId: string,
  input: AddFileInput,
): Promise<ProductDetail> {
  const product = await getProduct(productId);
  if (product.digitalDelivery !== 'file') {
    throw invalid('body.storageKey', 'Only products delivered as a file have files');
  }
  if (product.digitalAssets.length >= MAX_DIGITAL_FILES) {
    throw invalid('body.storageKey', `A product has at most ${MAX_DIGITAL_FILES} files`);
  }
  const sizeBytes = await uploadedFileSize(input.storageKey);
  if (sizeBytes === undefined) throw invalid('body.storageKey', 'Upload the file first');

  const errors = {
    digital_assets_storage_key_key: () =>
      invalid('body.storageKey', 'This file already belongs to a product'),
  };
  return withUniqueGuard(errors, () =>
    insertDigitalFile(productId, {
      storageKey: input.storageKey,
      filename: input.filename,
      sizeBytes: BigInt(sizeBytes),
    }),
  );
}

/** Takes a file off a product and deletes it from storage; buyers no longer get it. */
export async function removeDigitalFile(productId: string, fileId: string): Promise<void> {
  const product = await getProduct(productId);
  const file = product.digitalAssets.find(({ id }) => id === fileId);
  if (!file) throw new AppError('NOT_FOUND', 404, 'File not found');

  await deleteDigitalFileById(fileId);
  try {
    await deleteUploadedFile(file.storageKey);
  } catch (error) {
    // The file is already off the product; the object left behind only takes up space.
    logger.warn({ err: error, fileId }, 'Could not delete a removed digital file from storage');
  }
}

export type KeyImport = { added: number; skipped: number; available: number };

/**
 * Adds license keys to a product's pool, encrypted, with a fingerprint that finds repeats: a key
 * already in any pool, or listed twice, is skipped so it is never sold twice.
 */
export async function importLicenseKeys(
  productId: string,
  input: ImportKeysInput,
): Promise<KeyImport> {
  const product = await getProduct(productId);
  if (product.digitalDelivery !== 'license_key') {
    throw invalid('body.keys', 'Only license-key products have a key pool');
  }
  const keys = [...new Set(input.keys)];
  const added = await insertLicenseKeys(
    keys.map((key) => ({
      productId,
      keyEncrypted: encryptSecret(key),
      keyHash: fingerprintSecret(key),
    })),
  );
  // New keys can put a sold-out product back on sale.
  if (added > 0) void revalidateStore(productTags(productId));
  return {
    added,
    skipped: input.keys.length - added,
    available: await countAvailableKeys(productId),
  };
}

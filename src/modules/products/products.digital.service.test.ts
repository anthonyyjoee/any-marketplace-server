import { beforeEach, describe, expect, it, vi } from 'vitest';

import { decryptSecret, fingerprintSecret } from '@/lib/encryption';
import { logger } from '@/lib/logger';
import { revalidateStore } from '@/lib/revalidate';
import { buildProduct } from '@test/factories/products';
import { uniqueViolation } from '@test/fakes/db-errors';

import { addDigitalFile, importLicenseKeys, removeDigitalFile } from './products.digital.service';

const repository = vi.hoisted(() => ({ findProductById: vi.fn() }));
const digital = vi.hoisted(() => ({
  countAvailableKeys: vi.fn(),
  deleteDigitalFileById: vi.fn(),
  insertDigitalFile: vi.fn(),
  insertLicenseKeys: vi.fn(),
}));
const uploads = vi.hoisted(() => ({ deleteUploadedFile: vi.fn(), uploadedFileSize: vi.fn() }));

vi.mock('./products.repository', () => repository);
vi.mock('./products.digital.repository', () => digital);
vi.mock('@/modules/uploads/uploads.service', () => uploads);
vi.mock('@/lib/revalidate', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  revalidateStore: vi.fn(),
}));

const STORAGE_KEY = 'files/5f0c1f9e-8f2a-4c3b-9d4e-6a7b8c9d0e1f';
const asset = {
  id: '6e5d4c3b-2a19-4807-b6f5-e4d3c2b1a090',
  productId: '5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d',
  storageKey: STORAGE_KEY,
  filename: 'Resep.pdf',
  sizeBytes: 2048n,
  createdAt: new Date('2026-12-04T03:15:00.000Z'),
};
const fileProduct = buildProduct({ type: 'digital', digitalDelivery: 'file' });
const keyProduct = buildProduct({ type: 'digital', digitalDelivery: 'license_key' });

beforeEach(() => {
  vi.resetAllMocks();
  uploads.uploadedFileSize.mockResolvedValue(2048);
});

describe('addDigitalFile', () => {
  it('adds the uploaded file with its stored size', async () => {
    repository.findProductById.mockResolvedValue(fileProduct);

    await addDigitalFile(fileProduct.id, { storageKey: STORAGE_KEY, filename: 'Resep.pdf' });

    expect(digital.insertDigitalFile).toHaveBeenCalledWith(fileProduct.id, {
      storageKey: STORAGE_KEY,
      filename: 'Resep.pdf',
      sizeBytes: 2048n,
    });
  });

  it.each([
    ['a physical product', buildProduct()],
    ['a license-key product', keyProduct],
    [
      'a product with five files',
      buildProduct({ ...fileProduct, digitalAssets: Array(5).fill(asset) }),
    ],
  ])('refuses %s', async (_case, product) => {
    repository.findProductById.mockResolvedValue(product);

    await expect(
      addDigitalFile(product.id, { storageKey: STORAGE_KEY, filename: 'a.pdf' }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR', details: [{ path: 'body.storageKey' }] });
    expect(digital.insertDigitalFile).not.toHaveBeenCalled();
  });

  it('refuses a key with no upload, and a file another product has', async () => {
    repository.findProductById.mockResolvedValue(fileProduct);
    uploads.uploadedFileSize.mockResolvedValueOnce(undefined);
    await expect(
      addDigitalFile(fileProduct.id, { storageKey: STORAGE_KEY, filename: 'a.pdf' }),
    ).rejects.toThrow('Upload the file first');

    digital.insertDigitalFile.mockRejectedValue(uniqueViolation('digital_assets_storage_key_key'));
    await expect(
      addDigitalFile(fileProduct.id, { storageKey: STORAGE_KEY, filename: 'a.pdf' }),
    ).rejects.toThrow('already belongs to a product');
  });
});

describe('removeDigitalFile', () => {
  it('deletes the file and its stored object', async () => {
    repository.findProductById.mockResolvedValue({ ...fileProduct, digitalAssets: [asset] });

    await removeDigitalFile(fileProduct.id, asset.id);

    expect(digital.deleteDigitalFileById).toHaveBeenCalledWith(asset.id);
    expect(uploads.deleteUploadedFile).toHaveBeenCalledWith(STORAGE_KEY);
  });

  it('still succeeds, with a warning, when storage fails', async () => {
    repository.findProductById.mockResolvedValue({ ...fileProduct, digitalAssets: [asset] });
    uploads.deleteUploadedFile.mockRejectedValue(new Error('storage down'));
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);

    await removeDigitalFile(fileProduct.id, asset.id);

    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ fileId: asset.id }),
      expect.any(String),
    );
  });

  it('throws NOT_FOUND for a file of another product', async () => {
    repository.findProductById.mockResolvedValue(fileProduct);

    await expect(removeDigitalFile(fileProduct.id, asset.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(digital.deleteDigitalFileById).not.toHaveBeenCalled();
  });
});

describe('importLicenseKeys', () => {
  it('stores each key once, encrypted, and counts what was skipped', async () => {
    repository.findProductById.mockResolvedValue(keyProduct);
    digital.insertLicenseKeys.mockResolvedValue(1);
    digital.countAvailableKeys.mockResolvedValue(12);

    const result = await importLicenseKeys(keyProduct.id, { keys: ['K-1', 'K-2', 'K-1'] });

    const [rows] = digital.insertLicenseKeys.mock.calls[0] as [
      { productId: string; keyEncrypted: string; keyHash: string }[],
    ];
    expect(rows.map(({ keyEncrypted }) => decryptSecret(keyEncrypted))).toEqual(['K-1', 'K-2']);
    expect(rows.map(({ keyHash }) => keyHash)).toEqual(['K-1', 'K-2'].map(fingerprintSecret));
    expect(rows.every((row) => row.productId === keyProduct.id)).toBe(true);
    expect(result).toEqual({ added: 1, skipped: 2, available: 12 });
  });

  it('refuses a product that is not sold with license keys', async () => {
    repository.findProductById.mockResolvedValue(fileProduct);

    await expect(importLicenseKeys(fileProduct.id, { keys: ['K-1'] })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ path: 'body.keys' }],
    });
    expect(digital.insertLicenseKeys).not.toHaveBeenCalled();
  });
});

describe('telling the store', () => {
  it('names a key product when keys were added, not when every key was a repeat', async () => {
    repository.findProductById.mockResolvedValue(keyProduct);
    digital.countAvailableKeys.mockResolvedValue(1);
    digital.insertLicenseKeys.mockResolvedValueOnce(1).mockResolvedValueOnce(0);

    await importLicenseKeys(keyProduct.id, { keys: ['K-1'] });
    await importLicenseKeys(keyProduct.id, { keys: ['K-1'] });

    expect(revalidateStore).toHaveBeenCalledTimes(1);
    expect(revalidateStore).toHaveBeenCalledWith(['products', `product:${keyProduct.id}`]);
  });
});

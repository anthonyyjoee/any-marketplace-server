import { beforeEach, describe, expect, it, vi } from 'vitest';

import { revalidateStore } from '@/lib/revalidate';
import { buildImage, buildProduct } from '@test/factories/products';

import {
  addProductImage,
  removeProductImage,
  reorderProductImages,
  updateProductImage,
} from './products.images.service';

const repository = vi.hoisted(() => ({ findProductById: vi.fn() }));
const images = vi.hoisted(() => ({
  deleteImageById: vi.fn(),
  insertImage: vi.fn(),
  setImageOrder: vi.fn(),
  updateImageById: vi.fn(),
}));

vi.mock('./products.repository', () => repository);
vi.mock('./products.images.repository', () => images);
vi.mock('@/modules/uploads/uploads.service', () => ({
  uploadedImageUrl: (id: string) => `https://images.example.test/uploads/${id}`,
}));
vi.mock('@/lib/revalidate', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  revalidateStore: vi.fn(),
}));

const UPLOAD_ID = '0f1e2d3c-4b5a-4968-8776-655443322110';
const first = buildImage({ id: 'a1a1a1a1-0000-4000-8000-000000000001', sort: 0 });
const second = buildImage({
  id: 'b2b2b2b2-0000-4000-8000-000000000002',
  url: 'https://images.example.test/uploads/other',
  sort: 3,
});
const noAlt = { id: '', en: '' };

beforeEach(() => {
  vi.resetAllMocks();
  repository.findProductById.mockResolvedValue(buildProduct({ images: [first, second] }));
});

describe('addProductImage', () => {
  it('adds the uploaded image after the last one', async () => {
    const product = buildProduct({ images: [first, second] });

    await addProductImage(product.id, { uploadId: UPLOAD_ID, alt: { id: 'Kopi', en: 'Coffee' } });

    expect(images.insertImage).toHaveBeenCalledWith(product.id, {
      url: `https://images.example.test/uploads/${UPLOAD_ID}`,
      altId: 'Kopi',
      altEn: 'Coffee',
      sort: 4,
    });
  });

  it('starts at 0 on a product without images', async () => {
    repository.findProductById.mockResolvedValue(buildProduct());

    await addProductImage('id', { uploadId: UPLOAD_ID, alt: noAlt });

    expect(images.insertImage).toHaveBeenCalledWith('id', expect.objectContaining({ sort: 0 }));
  });

  it('refuses an image the product already has, and an eleventh image', async () => {
    const uploadId = first.url.split('/').at(-1) ?? '';
    await expect(addProductImage('id', { uploadId, alt: noAlt })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ path: 'body.uploadId' }],
    });

    const full = Array.from({ length: 10 }, (_, sort) => buildImage({ id: `${sort}`, sort }));
    repository.findProductById.mockResolvedValue(buildProduct({ images: full }));
    await expect(addProductImage('id', { uploadId: UPLOAD_ID, alt: noAlt })).rejects.toThrow(
      'at most 10 images',
    );
    expect(images.insertImage).not.toHaveBeenCalled();
  });
});

describe('updateProductImage', () => {
  it('changes the alt text of an image of the product', async () => {
    await updateProductImage('id', first.id, { alt: { id: 'Biji', en: 'Beans' } });

    expect(images.updateImageById).toHaveBeenCalledWith('id', first.id, {
      altId: 'Biji',
      altEn: 'Beans',
    });
  });

  it('links an image to an option value, and unlinks it with null', async () => {
    const roast = {
      key: 'roast',
      name: { id: 'Sangrai', en: 'Roast' },
      values: [{ key: 'dark', label: { id: 'Gelap', en: 'Dark' } }],
    };
    repository.findProductById.mockResolvedValue(
      buildProduct({ options: [roast], images: [first, second] }),
    );

    await updateProductImage('id', first.id, { option: { key: 'roast', value: 'dark' } });
    await updateProductImage('id', first.id, { option: null });

    expect(images.updateImageById).toHaveBeenNthCalledWith(1, 'id', first.id, {
      optionKey: 'roast',
      optionValue: 'dark',
    });
    expect(images.updateImageById).toHaveBeenNthCalledWith(2, 'id', first.id, {
      optionKey: null,
      optionValue: null,
    });
  });

  it('refuses a value the product’s options don’t have', async () => {
    await expect(
      updateProductImage('id', first.id, { option: { key: 'roast', value: 'dark' } }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(images.updateImageById).not.toHaveBeenCalled();
  });

  it('throws NOT_FOUND for an image of another product', async () => {
    await expect(updateProductImage('id', UPLOAD_ID, { alt: noAlt })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

describe('reorderProductImages', () => {
  it('saves the new order', async () => {
    await reorderProductImages('id', { ids: [second.id, first.id] });

    expect(images.setImageOrder).toHaveBeenCalledWith('id', [second.id, first.id]);
  });

  it.each([
    ['one is missing', [first.id]],
    ['one is listed twice', [first.id, first.id]],
    ['one is not the product’s', [first.id, UPLOAD_ID]],
  ])('throws VALIDATION_ERROR when %s', async (_case, ids) => {
    await expect(reorderProductImages('id', { ids })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ path: 'body.ids' }],
    });
    expect(images.setImageOrder).not.toHaveBeenCalled();
  });
});

describe('removeProductImage', () => {
  it('deletes an image of the product', async () => {
    await removeProductImage('id', second.id);

    expect(images.deleteImageById).toHaveBeenCalledWith(second.id);
  });

  it('throws NOT_FOUND for an image of another product', async () => {
    await expect(removeProductImage('id', UPLOAD_ID)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(images.deleteImageById).not.toHaveBeenCalled();
  });
});

describe('telling the store', () => {
  it('names the product after each image change', async () => {
    await addProductImage('id', { uploadId: UPLOAD_ID, alt: noAlt });
    await updateProductImage('id', first.id, { alt: noAlt });
    await reorderProductImages('id', { ids: [second.id, first.id] });
    await removeProductImage('id', second.id);

    expect(revalidateStore).toHaveBeenCalledTimes(4);
    expect(revalidateStore).toHaveBeenCalledWith(['products', 'product:id']);
  });
});

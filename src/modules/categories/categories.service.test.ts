import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Prisma } from '@/generated/prisma/client';
import { revalidateStore } from '@/lib/revalidate';
import { buildCategory } from '@test/factories/categories';

import {
  categoryTreeIds,
  createCategory,
  deleteCategory,
  reorderCategories,
  updateCategory,
} from './categories.service';

const repository = vi.hoisted(() => ({
  deleteCategoryById: vi.fn(),
  findCategories: vi.fn(),
  findCategoryById: vi.fn(),
  findCategoryWithSlug: vi.fn(),
  findPublicCategories: vi.fn(),
  findSiblingIds: vi.fn(),
  findSubtreeIds: vi.fn(),
  insertCategory: vi.fn(),
  maxSiblingSort: vi.fn(),
  setSortOrder: vi.fn(),
  updateCategoryById: vi.fn(),
}));

vi.mock('./categories.repository', () => repository);
vi.mock('@/lib/revalidate', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  revalidateStore: vi.fn(),
}));

const PARENT_ID = '0b7e2c4a-1d3f-4a5b-9c8d-7e6f5a4b3c2d';
const input = {
  name: { id: 'Teh', en: 'Tea' },
  slug: { id: 'teh', en: 'tea' },
  parentId: null,
};

beforeEach(() => {
  vi.resetAllMocks();
  repository.findCategoryWithSlug.mockResolvedValue(null);
  repository.maxSiblingSort.mockResolvedValue(-1);
});

describe('createCategory', () => {
  it('adds the category after its last sibling', async () => {
    repository.maxSiblingSort.mockResolvedValue(4);

    await createCategory(input);

    expect(repository.insertCategory).toHaveBeenCalledWith({
      parentId: null,
      nameId: 'Teh',
      nameEn: 'Tea',
      slugId: 'teh',
      slugEn: 'tea',
      sort: 5,
    });
  });

  it('throws SLUG_TAKEN naming the language whose slug is used', async () => {
    repository.findCategoryWithSlug.mockResolvedValue(buildCategory({ slugId: 'teh' }));

    await expect(createCategory(input)).rejects.toMatchObject({
      code: 'SLUG_TAKEN',
      status: 409,
      details: [{ path: 'body.slug.id', message: 'Already used by another category' }],
    });
    expect(repository.insertCategory).not.toHaveBeenCalled();
  });

  it('throws SLUG_TAKEN when the same slug is saved at the same moment', async () => {
    repository.insertCategory.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: 'test' }),
    );

    await expect(createCategory(input)).rejects.toMatchObject({ code: 'SLUG_TAKEN', status: 409 });
  });

  it('throws VALIDATION_ERROR when the parent does not exist', async () => {
    repository.findCategoryById.mockResolvedValue(null);

    await expect(createCategory({ ...input, parentId: PARENT_ID })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ path: 'body.parentId', message: 'Parent category not found' }],
    });
  });

  it('throws VALIDATION_ERROR when the parent is itself a subcategory', async () => {
    repository.findCategoryById.mockResolvedValue(buildCategory({ id: PARENT_ID, parentId: 'x' }));

    await expect(createCategory({ ...input, parentId: PARENT_ID })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ path: 'body.parentId', message: 'Subcategories cannot have subcategories' }],
    });
  });
});

describe('updateCategory', () => {
  it('changes only the given fields', async () => {
    const category = buildCategory();
    repository.findCategoryById.mockResolvedValue(category);

    await updateCategory(category.id, { name: { id: 'Kopi Bubuk', en: 'Ground Coffee' } });

    expect(repository.updateCategoryById).toHaveBeenCalledWith(category.id, {
      nameId: 'Kopi Bubuk',
      nameEn: 'Ground Coffee',
    });
  });

  it('checks slugs against other categories only', async () => {
    const category = buildCategory();
    repository.findCategoryById.mockResolvedValue(category);

    await updateCategory(category.id, { slug: { id: 'kopi', en: 'coffee' } });

    expect(repository.findCategoryWithSlug).toHaveBeenCalledWith(
      { id: 'kopi', en: 'coffee' },
      category.id,
    );
  });

  it('puts a moved category at the end of its new parent', async () => {
    const category = buildCategory();
    repository.findCategoryById.mockImplementation((id: string) =>
      Promise.resolve(id === PARENT_ID ? buildCategory({ id: PARENT_ID }) : category),
    );
    repository.maxSiblingSort.mockResolvedValue(2);

    await updateCategory(category.id, { parentId: PARENT_ID });

    expect(repository.updateCategoryById).toHaveBeenCalledWith(category.id, {
      parentId: PARENT_ID,
      sort: 3,
    });
  });

  it('refuses to make a category its own parent', async () => {
    const category = buildCategory();
    repository.findCategoryById.mockResolvedValue(category);

    await expect(updateCategory(category.id, { parentId: category.id })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
  });

  it('refuses to nest a category that has subcategories', async () => {
    const category = buildCategory({ _count: { products: 0, children: 2 } });
    repository.findCategoryById.mockResolvedValue(category);

    await expect(updateCategory(category.id, { parentId: PARENT_ID })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    expect(repository.updateCategoryById).not.toHaveBeenCalled();
  });

  it('throws NOT_FOUND when the category does not exist', async () => {
    repository.findCategoryById.mockResolvedValue(null);

    await expect(updateCategory('missing', {})).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('deleteCategory', () => {
  it('deletes an empty category', async () => {
    const category = buildCategory();
    repository.findCategoryById.mockResolvedValue(category);

    await deleteCategory(category.id);

    expect(repository.deleteCategoryById).toHaveBeenCalledWith(category.id);
  });

  it('throws CATEGORY_IN_USE while the category has products', async () => {
    repository.findCategoryById.mockResolvedValue(
      buildCategory({ _count: { products: 3, children: 0 } }),
    );

    await expect(deleteCategory('id')).rejects.toMatchObject({
      code: 'CATEGORY_IN_USE',
      status: 409,
      details: { productCount: 3, childCount: 0 },
    });
    expect(repository.deleteCategoryById).not.toHaveBeenCalled();
  });
});

describe('reorderCategories', () => {
  const [a, b] = ['a6d3e8f1-0000-4000-8000-000000000001', 'a6d3e8f1-0000-4000-8000-000000000002'];

  it('saves the new order when every sibling is listed once', async () => {
    repository.findSiblingIds.mockResolvedValue([a, b]);
    repository.findCategories.mockResolvedValue([]);

    await reorderCategories({ parentId: null, ids: [b, a] });

    expect(repository.setSortOrder).toHaveBeenCalledWith([b, a]);
  });

  it.each([
    ['a sibling is missing', [a]],
    ['an id is repeated', [a, a]],
    ['an id is not a sibling', [a, b, PARENT_ID]],
  ])('throws VALIDATION_ERROR when %s', async (_case, ids) => {
    repository.findSiblingIds.mockResolvedValue([a, b]);

    await expect(reorderCategories({ parentId: null, ids })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    expect(repository.setSortOrder).not.toHaveBeenCalled();
  });
});

describe('categoryTreeIds', () => {
  it('is the category with its subcategories', async () => {
    repository.findSubtreeIds.mockResolvedValue(['parent', 'child']);

    expect(await categoryTreeIds('parent')).toEqual(['parent', 'child']);
    expect(repository.findSubtreeIds).toHaveBeenCalledWith('parent');
  });
});

describe('telling the store', () => {
  it('names the menus and product lists after each change', async () => {
    const category = buildCategory();
    repository.findCategoryById.mockResolvedValue(category);
    repository.findSiblingIds.mockResolvedValue([category.id]);
    repository.findCategories.mockResolvedValue([]);

    await createCategory(input);
    await updateCategory(category.id, { name: { id: 'Teh', en: 'Tea' } });
    await deleteCategory(category.id);
    await reorderCategories({ parentId: null, ids: [category.id] });

    expect(revalidateStore).toHaveBeenCalledTimes(4);
    expect(revalidateStore).toHaveBeenCalledWith(['categories', 'products']);
  });
});

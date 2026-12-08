import { uniqueViolationIndex } from '@/lib/db-errors';
import { AppError } from '@/lib/errors/app-error';
import type { ValidationIssue } from '@/lib/validate';

import type { ProductDetail } from './products.repository';

/** A 400 VALIDATION_ERROR about one field, in the same shape `validate()` uses. */
export function invalid(path: string, message: string): AppError {
  const issue: ValidationIssue = { path, message };
  return new AppError('VALIDATION_ERROR', 400, message, [issue]);
}

export function slugTaken(paths: string[]): AppError {
  return new AppError(
    'SLUG_TAKEN',
    409,
    'Another product uses this slug',
    paths.map((path) => ({ path, message: 'Already used by another product' })),
  );
}

export function skuTaken(path: string): AppError {
  return new AppError('SKU_TAKEN', 409, 'Another variant uses this SKU', [
    { path, message: 'Already used by another variant' },
  ]);
}

/** Unique index name → the error a violation of it means for the admin. */
export type UniqueIndexErrors = Record<string, () => AppError>;

/**
 * Runs a write, turning a unique violation into SLUG_TAKEN or SKU_TAKEN: the checks before it
 * can't see a product saved with the same slug or SKU at the same moment.
 */
export async function withUniqueGuard<T>(
  errors: UniqueIndexErrors,
  write: () => Promise<T>,
): Promise<T> {
  try {
    return await write();
  } catch (error) {
    const index = uniqueViolationIndex(error);
    // The name from the database is only compared, never used to look anything up.
    const match = Object.entries(errors).find(([name]) => name === index);
    if (match) throw match[1]();
    throw error;
  }
}

/** The product's variant with this id; NOT_FOUND when it belongs to another product. */
export function findVariant(
  product: ProductDetail,
  variantId: string,
): ProductDetail['variants'][number] {
  const variant = product.variants.find(({ id }) => id === variantId);
  if (!variant) throw new AppError('NOT_FOUND', 404, 'Variant not found');
  return variant;
}

/** A compare-at price means a discount, so it must be above the price. */
export function compareAtPriceProblem(
  price: number,
  compareAtPrice: number | null,
  path: string,
): ValidationIssue | undefined {
  if (compareAtPrice === null || compareAtPrice > price) return undefined;
  return { path, message: 'Compare-at price must be higher than the price' };
}

type PricedVariant = { price: number; compareAtPrice: number | null; weightG: number | null };

/**
 * What is wrong with a variant for this product type: physical variants need a weight for shipping
 * rates, and a compare-at price must be above the price to mean a discount.
 */
export function variantProblems(
  type: 'physical' | 'digital',
  variant: PricedVariant,
  path: string,
): ValidationIssue[] {
  const problems: ValidationIssue[] = [];
  if (type === 'physical' && variant.weightG === null) {
    problems.push({ path: `${path}.weightG`, message: 'Physical products need a weight' });
  }
  const compareAt = compareAtPriceProblem(
    variant.price,
    variant.compareAtPrice,
    `${path}.compareAtPrice`,
  );
  if (compareAt) problems.push(compareAt);
  return problems;
}

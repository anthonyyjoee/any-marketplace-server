import { AppError } from '@/lib/errors/app-error';
import type { ValidationIssue } from '@/lib/validate';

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
  if (variant.compareAtPrice !== null && variant.compareAtPrice <= variant.price) {
    problems.push({
      path: `${path}.compareAtPrice`,
      message: 'Compare-at price must be higher than the price',
    });
  }
  return problems;
}

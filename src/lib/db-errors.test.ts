import { describe, expect, it } from 'vitest';

import { Prisma } from '@/generated/prisma/client';

import { isUniqueViolation, uniqueViolationIndex } from './db-errors';

function prismaError(code: string, meta?: Record<string, unknown>): Error {
  return new Prisma.PrismaClientKnownRequestError('failed', { code, clientVersion: 'test', meta });
}

describe('isUniqueViolation', () => {
  it('recognises a unique constraint error', () => {
    expect(isUniqueViolation(prismaError('P2002'))).toBe(true);
  });

  it('ignores other errors', () => {
    expect(isUniqueViolation(prismaError('P2025'))).toBe(false);
    expect(isUniqueViolation(new Error('P2002'))).toBe(false);
  });
});

describe('uniqueViolationIndex', () => {
  it('names the index Postgres reported through the driver adapter', () => {
    const error = prismaError('P2002', {
      driverAdapterError: { cause: { constraint: { index: 'products_slug_id_key' } } },
    });

    expect(uniqueViolationIndex(error)).toBe('products_slug_id_key');
  });

  it('is undefined when the index is unknown or the error is not a unique violation', () => {
    expect(uniqueViolationIndex(prismaError('P2002'))).toBeUndefined();
    expect(uniqueViolationIndex(new Error('x'))).toBeUndefined();
  });
});

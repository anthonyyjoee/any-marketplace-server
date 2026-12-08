import { describe, expect, it } from 'vitest';

import { Prisma } from '@/generated/prisma/client';

import { isUniqueViolation } from './db-errors';

function prismaError(code: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('failed', { code, clientVersion: 'test' });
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

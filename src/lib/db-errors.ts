import { Prisma } from '@/generated/prisma/client';

/** A unique constraint rejected the write (Prisma P2002), e.g. a slug saved twice at once. */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

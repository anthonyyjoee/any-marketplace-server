import type { Prisma, Profile } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';

export function findProfileById(id: string): Promise<Profile | null> {
  return prisma.profile.findUnique({ where: { id } });
}

export function updateProfileById(id: string, data: Prisma.ProfileUpdateInput): Promise<Profile> {
  return prisma.profile.update({ where: { id }, data });
}

import type { Locale, PageContent, Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';

export async function findContent(key: string, locale: Locale): Promise<PageContent | null> {
  return prisma.pageContent.findUnique({ where: { key_locale: { key, locale } } });
}

export async function findContentInEveryLocale(key: string): Promise<PageContent[]> {
  return prisma.pageContent.findMany({ where: { key } });
}

/** Saves each language's document in one transaction, so a page is never half updated. */
export async function saveContent(
  key: string,
  documents: { locale: Locale; value: Prisma.InputJsonValue }[],
): Promise<PageContent[]> {
  return prisma.$transaction(
    documents.map(({ locale, value }) =>
      prisma.pageContent.upsert({
        where: { key_locale: { key, locale } },
        create: { key, locale, value },
        update: { value },
      }),
    ),
  );
}

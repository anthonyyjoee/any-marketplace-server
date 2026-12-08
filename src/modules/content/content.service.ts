import { AppError } from '@/lib/errors/app-error';
import { LOCALES } from '@/lib/localized';
import type { Locale } from '@/lib/localized';
import { contentTags, revalidateStore } from '@/lib/revalidate';
import type { ValidationIssue } from '@/lib/validate';
import { isUploadedImageUrl } from '@/modules/uploads/uploads.service';

import type { ContentKey } from './content.constants';
import { findContent, findContentInEveryLocale, saveContent } from './content.repository';
import type { AdminContentResponse, LandingContent, SaveContentInput } from './content.schemas';

type StoredContent = { locale: Locale; value: unknown };

/** Stored documents were validated when saved. */
function byLocale(rows: StoredContent[]): AdminContentResponse {
  const find = (locale: Locale) =>
    (rows.find((row) => row.locale === locale)?.value as LandingContent | undefined) ?? null;
  return { id: find('id'), en: find('en') };
}

/** A page's content in one language; NOT_FOUND until the admin first saves it. */
export async function getPageContent(key: ContentKey, locale: Locale): Promise<LandingContent> {
  const row = await findContent(key, locale);
  if (!row) throw new AppError('NOT_FOUND', 404, 'Content not found');
  return row.value as LandingContent;
}

/** A page's content in both languages, for the admin's editor. */
export async function getContentForEditing(key: ContentKey): Promise<AdminContentResponse> {
  return byLocale(await findContentInEveryLocale(key));
}

/** Images must be uploads, so the page only ever loads them from our own storage. */
function imageProblems(input: SaveContentInput): ValidationIssue[] {
  return LOCALES.flatMap((locale) => {
    const image = input[locale].hero.image;
    if (!image || isUploadedImageUrl(image.url)) return [];
    return [{ path: `body.${locale}.hero.image.url`, message: 'Upload the image first' }];
  });
}

/** Replaces the page's content in both languages. */
export async function savePageContent(
  key: ContentKey,
  input: SaveContentInput,
): Promise<AdminContentResponse> {
  const problems = imageProblems(input);
  if (problems.length > 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'Invalid content', problems);
  }
  const rows = await saveContent(
    key,
    LOCALES.map((locale) => ({ locale, value: input[locale] })),
  );
  void revalidateStore(contentTags(key));
  return byLocale(rows);
}

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { revalidateStore } from '@/lib/revalidate';

import type { LandingContent } from './content.schemas';
import { getContentForEditing, getPageContent, savePageContent } from './content.service';

const repository = vi.hoisted(() => ({
  findContent: vi.fn(),
  findContentInEveryLocale: vi.fn(),
  saveContent: vi.fn(),
}));
const uploads = vi.hoisted(() => ({ isUploadedImageUrl: vi.fn() }));

vi.mock('./content.repository', () => repository);
vi.mock('@/modules/uploads/uploads.service', () => uploads);
vi.mock('@/lib/revalidate', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  revalidateStore: vi.fn(),
}));

function landing(title: string, image: LandingContent['hero']['image'] = null): LandingContent {
  return {
    hero: { title, subtitle: '', cta: null, image },
    values: [],
    featuredProductIds: [],
    testimonials: [],
    faq: [],
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  repository.saveContent.mockImplementation(
    (key: string, documents: { locale: string; value: unknown }[]) =>
      Promise.resolve(documents.map((document) => ({ key, ...document }))),
  );
});

describe('getPageContent', () => {
  it('is the document saved for that language', async () => {
    repository.findContent.mockResolvedValue({ locale: 'id', value: landing('Kopi') });

    expect(await getPageContent('landing', 'id')).toEqual(landing('Kopi'));
    expect(repository.findContent).toHaveBeenCalledWith('landing', 'id');
  });

  it('is not found until the admin saves it', async () => {
    repository.findContent.mockResolvedValue(null);

    await expect(getPageContent('landing', 'en')).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
  });
});

describe('getContentForEditing', () => {
  it('has null for a language never saved', async () => {
    repository.findContentInEveryLocale.mockResolvedValue([
      { locale: 'en', value: landing('Coffee') },
    ]);

    expect(await getContentForEditing('landing')).toEqual({ id: null, en: landing('Coffee') });
  });
});

describe('savePageContent', () => {
  it('saves both languages together', async () => {
    const input = { id: landing('Kopi'), en: landing('Coffee') };

    expect(await savePageContent('landing', input)).toEqual(input);
    expect(repository.saveContent).toHaveBeenCalledWith('landing', [
      { locale: 'id', value: input.id },
      { locale: 'en', value: input.en },
    ]);
  });

  it('refuses an image that is not an upload, and saves nothing', async () => {
    uploads.isUploadedImageUrl.mockImplementation((url: string) => url.includes('/uploads/'));
    const input = {
      id: landing('Kopi', { url: 'https://images.example.test/uploads/a', alt: '' }),
      en: landing('Coffee', { url: 'https://elsewhere.example/a.webp', alt: '' }),
    };

    await expect(savePageContent('landing', input)).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ path: 'body.en.hero.image.url' }],
    });
    expect(repository.saveContent).not.toHaveBeenCalled();
  });
});

describe('telling the store', () => {
  it('names the page after it is saved, and nothing when refused', async () => {
    await savePageContent('landing', { id: landing('Kopi'), en: landing('Coffee') });
    uploads.isUploadedImageUrl.mockReturnValue(false);
    const image = { url: 'https://elsewhere.example/a.webp', alt: '' };
    await expect(
      savePageContent('landing', { id: landing('Kopi', image), en: landing('Coffee') }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });

    expect(revalidateStore).toHaveBeenCalledTimes(1);
    expect(revalidateStore).toHaveBeenCalledWith(['content:landing']);
  });
});

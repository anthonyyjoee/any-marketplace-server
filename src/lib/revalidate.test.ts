import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CATEGORY_TAGS, contentTags, productTags, revalidateStore } from './revalidate';

const URL = 'https://store.example.test/api/revalidate';
const SECRET = 'a-shared-secret-at-least-32-characters-long';

const env = vi.hoisted(() => ({
  STORE_REVALIDATE_URL: undefined as string | undefined,
  REVALIDATE_SECRET: undefined as string | undefined,
}));
const logger = vi.hoisted(() => ({ warn: vi.fn() }));

vi.mock('@/config/env', () => ({ env }));
vi.mock('@/lib/logger', () => ({ logger }));

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  Object.assign(env, { STORE_REVALIDATE_URL: URL, REVALIDATE_SECRET: SECRET });
  fetchMock.mockReset();
  logger.warn.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('revalidateStore', () => {
  it('posts the tags to the store with the shared secret', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));

    await revalidateStore(['products', 'product:p1']);

    expect(fetchMock).toHaveBeenCalledWith(
      URL,
      expect.objectContaining({
        method: 'POST',
        headers: { Authorization: `Bearer ${SECRET}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ tags: ['products', 'product:p1'] }),
        signal: expect.any(AbortSignal) as AbortSignal,
      }),
    );
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('does nothing when the store is not configured', async () => {
    Object.assign(env, { STORE_REVALIDATE_URL: undefined, REVALIDATE_SECRET: undefined });

    await revalidateStore(['products']);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('only logs when the store refuses or is unreachable, never the secret', async () => {
    fetchMock.mockResolvedValueOnce(new Response('no', { status: 401 }));
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));

    await expect(revalidateStore(['products'])).resolves.toBeUndefined();
    await expect(revalidateStore(['categories'])).resolves.toBeUndefined();

    expect(logger.warn).toHaveBeenCalledTimes(2);
    expect(logger.warn).toHaveBeenCalledWith(
      { status: 401, tags: ['products'] },
      'store revalidation failed',
    );
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain(SECRET);
  });
});

describe('tags', () => {
  it('names what each change affects', () => {
    expect(productTags('p1')).toEqual(['products', 'product:p1']);
    expect(CATEGORY_TAGS).toEqual(['categories', 'products']);
    expect(contentTags('landing')).toEqual(['content:landing']);
  });
});

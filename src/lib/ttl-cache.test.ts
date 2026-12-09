import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTtlCache } from './ttl-cache';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('createTtlCache', () => {
  it('returns a value until it expires', () => {
    const cache = createTtlCache<number>({ ttlMs: 1000, maxEntries: 10 });
    cache.set('a', 1);

    vi.advanceTimersByTime(999);
    const before = cache.get('a');
    vi.advanceTimersByTime(1);

    expect(before).toBe(1);
    expect(cache.get('a')).toBeUndefined();
  });

  it('drops the oldest entry when it holds too many', () => {
    const cache = createTtlCache<number>({ ttlMs: 1000, maxEntries: 2 });

    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('a', 3);
    cache.set('c', 4);

    expect([cache.get('a'), cache.get('b'), cache.get('c')]).toEqual([3, undefined, 4]);
  });
});

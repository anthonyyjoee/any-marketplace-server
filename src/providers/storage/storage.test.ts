import { afterEach, describe, expect, it } from 'vitest';

import { createFakeStorage } from '@test/fakes/storage';

import { getStorage, setStorage } from './storage';

afterEach(() => {
  setStorage(undefined);
});

describe('getStorage', () => {
  it('creates the R2 storage from the environment once', () => {
    const storage = getStorage();

    expect(storage.publicUrl('a.webp')).toBe('https://images.example.test/a.webp');
    expect(getStorage()).toBe(storage);
  });

  it('returns the storage a test put in place', () => {
    const fake = createFakeStorage();

    setStorage(fake);

    expect(getStorage()).toBe(fake);
  });
});

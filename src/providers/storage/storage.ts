import { env } from '@/config/env';

import { createR2Storage } from './r2/r2.storage';
import type { StorageProvider } from './storage.provider';

let provider: StorageProvider | undefined;

/** The app's file storage, created on first use from the environment. */
export function getStorage(): StorageProvider {
  provider ??= createR2Storage({
    endpoint: env.STORAGE_ENDPOINT,
    region: env.STORAGE_REGION,
    accessKeyId: env.STORAGE_ACCESS_KEY_ID,
    secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY,
    publicBucket: env.STORAGE_PUBLIC_BUCKET,
    privateBucket: env.STORAGE_PRIVATE_BUCKET,
    publicUrl: env.STORAGE_PUBLIC_URL,
  });
  return provider;
}

/** Replaces the storage, for tests (pass a fake from `test/fakes/storage`). */
export function setStorage(storage: StorageProvider | undefined): void {
  provider = storage;
}

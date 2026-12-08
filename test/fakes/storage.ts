import type { Readable } from 'node:stream';

import type {
  StorageObject,
  StorageProvider,
  StorageVisibility,
} from '@/providers/storage/storage.provider';

export type StoredFile = Omit<StorageObject, 'body'> & { body: Buffer };

export type FakeStorage = StorageProvider & {
  /** Everything stored, by `<visibility>/<key>`. */
  files: Map<string, StoredFile>;
  file(visibility: StorageVisibility, key: string): StoredFile | undefined;
};

const PUBLIC_URL = 'https://images.example.test';

async function toBuffer(body: Buffer | Readable): Promise<Buffer> {
  if (Buffer.isBuffer(body)) return body;
  const chunks: Buffer[] = [];
  for await (const chunk of body) chunks.push(Buffer.from(chunk as Uint8Array));
  return Buffer.concat(chunks);
}

/** In-memory storage for tests: keeps what was put, so tests can inspect it. */
export function createFakeStorage(): FakeStorage {
  const files = new Map<string, StoredFile>();
  const id = (visibility: StorageVisibility, key: string): string => `${visibility}/${key}`;

  return {
    files,
    file: (visibility, key) => files.get(id(visibility, key)),
    async put(object) {
      files.set(id(object.visibility, object.key), {
        ...object,
        body: await toBuffer(object.body),
      });
    },
    stat(visibility, key) {
      const file = files.get(id(visibility, key));
      return Promise.resolve(file && { sizeBytes: file.body.length });
    },
    remove(visibility, keys) {
      for (const key of keys) files.delete(id(visibility, key));
      return Promise.resolve();
    },
    publicUrl: (key) => `${PUBLIC_URL}/${key}`,
    signedDownloadUrl: (key, { expiresInSeconds }) =>
      Promise.resolve(`${PUBLIC_URL}/signed/${key}?expires=${expiresInSeconds}`),
  };
}

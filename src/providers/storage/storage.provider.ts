import type { Readable } from 'node:stream';

/** Public objects (product images) are served to anyone; private ones only through signed URLs. */
export type StorageVisibility = 'public' | 'private';

export type StorageObject = {
  visibility: StorageVisibility;
  /** Path inside the bucket, e.g. `uploads/<imageId>-640.webp`. */
  key: string;
  /** A stream must come with its `contentLength`. */
  body: Buffer | Readable;
  contentLength?: number;
  contentType: string;
  cacheControl?: string;
};

export type SignedDownloadOptions = {
  expiresInSeconds: number;
  /** The name the browser saves the file as. */
  filename: string;
};

/** Where uploaded files live. The API talks to R2 only through this interface. */
export type StorageProvider = {
  put(object: StorageObject): Promise<void>;
  /** The size of an object, or undefined when there is none. */
  stat(visibility: StorageVisibility, key: string): Promise<{ sizeBytes: number } | undefined>;
  /** Deletes objects; keys that don't exist are ignored. */
  remove(visibility: StorageVisibility, keys: string[]): Promise<void>;
  /** The public URL of an object in the public bucket. */
  publicUrl(key: string): string;
  /** A URL that downloads a private object until it expires. Never log it. */
  signedDownloadUrl(key: string, options: SignedDownloadOptions): Promise<string>;
};

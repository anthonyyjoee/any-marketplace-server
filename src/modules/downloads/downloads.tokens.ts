import { readSignedValue, signValue } from '@/lib/encryption';

const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/;

export type DownloadTarget = { downloadId: string; fileId: string };

/**
 * The token in a purchase's download link for one of its files: the download and file ids,
 * signed. It doesn't expire; the purchase's download limit bounds it.
 */
export function downloadToken({ downloadId, fileId }: DownloadTarget): string {
  return signValue(`${downloadId}.${fileId}`);
}

/** The download and file a token names; null when it isn't one `downloadToken` made. */
export function readDownloadToken(token: string): DownloadTarget | null {
  const [downloadId, fileId, ...rest] = readSignedValue(token)?.split('.') ?? [];
  if (!downloadId || !fileId || rest.length > 0) return null;
  if (!UUID.test(downloadId) || !UUID.test(fileId)) return null;
  return { downloadId, fileId };
}

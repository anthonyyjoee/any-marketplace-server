import { randomUUID } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setStorage } from '@/providers/storage/storage';
import { createFakeStorage } from '@test/fakes/storage';

import { createDownloads, startDownload } from './downloads.service';
import { downloadToken } from './downloads.tokens';

const repository = vi.hoisted(() => ({
  findFileItems: vi.fn(),
  insertDownloads: vi.fn(),
  findDownloadFile: vi.fn(),
  countDownload: vi.fn(),
}));

vi.mock('./downloads.repository', () => repository);

const tx = { tx: true } as never;
const now = new Date('2026-12-10T10:30:00Z');
const target = { downloadId: randomUUID(), fileId: randomUUID() };
const token = downloadToken(target);

function found(status: string, files = [{ storageKey: 'files/guide.pdf', filename: 'Guide.pdf' }]) {
  repository.findDownloadFile.mockResolvedValue({
    orderItem: { order: { status }, product: { digitalAssets: files } },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  setStorage(createFakeStorage());
  repository.countDownload.mockResolvedValue(true);
});

afterEach(() => {
  setStorage(undefined);
});

describe('createDownloads', () => {
  it('opens a download for each item delivered as a file', async () => {
    repository.findFileItems.mockResolvedValue([{ id: 'item-1' }, { id: 'item-2' }]);

    const count = await createDownloads(tx, 'order-1');

    expect(count).toBe(2);
    expect(repository.findFileItems).toHaveBeenCalledWith(tx, 'order-1');
    expect(repository.insertDownloads).toHaveBeenCalledWith(tx, ['item-1', 'item-2']);
  });
});

describe('startDownload', () => {
  it('counts a download and hands out a 15-minute storage link', async () => {
    found('completed');

    const url = await startDownload(token, now);

    expect(url).toBe('https://images.example.test/signed/files/guide.pdf?expires=900');
    expect(repository.findDownloadFile).toHaveBeenCalledWith(target.downloadId, target.fileId);
    expect(repository.countDownload).toHaveBeenCalledWith(target.downloadId, now);
  });

  it('refuses once the purchase has no downloads left', async () => {
    found('paid');
    repository.countDownload.mockResolvedValue(false);

    await expect(startDownload(token, now)).rejects.toMatchObject({
      code: 'DOWNLOAD_LIMIT_REACHED',
      status: 403,
    });
  });

  it.each([
    ['a token that is not valid', () => 'nope'],
    ['a download that does not exist', () => repository.findDownloadFile.mockResolvedValue(null)],
    ['a file no longer on the product', () => found('paid', [])],
    ['a refunded order', () => found('refunded')],
    ['a cancelled order', () => found('cancelled')],
  ])('is not found for %s, counting nothing', async (_case, arrange) => {
    const given = arrange();

    await expect(
      startDownload(typeof given === 'string' ? given : token, now),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(repository.countDownload).not.toHaveBeenCalled();
  });
});

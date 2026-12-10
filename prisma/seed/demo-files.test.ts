import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PrismaClient } from '@/generated/prisma/client';
import { setStorage } from '@/providers/storage/storage';
import { createFakeStorage } from '@test/fakes/storage';
import type { FakeStorage } from '@test/fakes/storage';

import type { SeedProduct } from './demo-data';
import { placeholderPdf, seedDemoFiles } from './demo-files';

const ebook = {
  type: 'digital',
  name: { id: 'E-book Resep Kopi Susu', en: 'Iced Coffee Recipes E-book' },
  asset: { storageKey: 'seed/resep-kopi-susu.pdf', filename: 'resep.pdf', sizeBytes: 2_400_000n },
} as SeedProduct;
const coffee = { type: 'physical', name: { id: 'Kopi', en: 'Coffee' } } as SeedProduct;

let storage: FakeStorage;
const updateMany = vi.fn();
const prisma = { digitalAsset: { updateMany } } as unknown as PrismaClient;

beforeEach(() => {
  storage = createFakeStorage();
  setStorage(storage);
});

afterEach(() => {
  setStorage(undefined);
  vi.clearAllMocks();
});

describe('placeholderPdf', () => {
  it('renders a PDF', async () => {
    const pdf = await placeholderPdf('E-book Panduan Seduh Manual');

    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });
});

describe('seedDemoFiles', () => {
  it('uploads a missing demo file privately and records its real size', async () => {
    const added = await seedDemoFiles(prisma, [ebook, coffee]);

    const file = storage.file('private', 'seed/resep-kopi-susu.pdf');
    expect(added).toBe(1);
    expect(file?.contentType).toBe('application/pdf');
    expect(updateMany).toHaveBeenCalledWith({
      where: { storageKey: 'seed/resep-kopi-susu.pdf' },
      data: { sizeBytes: BigInt(file?.body.length ?? 0) },
    });
  });

  it('leaves a file already there, keeping its size', async () => {
    const real = Buffer.from('%PDF-1.7 the real file');
    await storage.put({
      visibility: 'private',
      key: 'seed/resep-kopi-susu.pdf',
      body: real,
      contentType: 'application/pdf',
    });

    const added = await seedDemoFiles(prisma, [ebook]);

    expect(added).toBe(0);
    expect(storage.file('private', 'seed/resep-kopi-susu.pdf')?.body.toString()).toContain('real');
    expect(updateMany).toHaveBeenCalledWith({
      where: { storageKey: 'seed/resep-kopi-susu.pdf' },
      data: { sizeBytes: BigInt(real.length) },
    });
  });
});

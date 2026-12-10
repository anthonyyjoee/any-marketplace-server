import PDFDocument from 'pdfkit';

import type { PrismaClient } from '@/generated/prisma/client';
import { getStorage } from '@/providers/storage/storage';

import { demoProducts } from './demo-data';
import type { SeedProduct } from './demo-data';

/** A short PDF standing in for a demo e-book: its title and a note that it is a sample. */
export function placeholderPdf(title: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A5', margin: 48, info: { Title: title } });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.fontSize(20).text(title);
    doc.moveDown().fontSize(11).text('Contoh file untuk toko demo.');
    doc.text('A sample file for the demo store.');
    doc.end();
  });
}

/**
 * Puts the file of every demo digital product into private storage unless it is there already,
 * and records its real size, so buying a demo e-book downloads something. Returns how many files
 * were uploaded.
 */
export async function seedDemoFiles(
  prisma: PrismaClient,
  products: readonly SeedProduct[] = demoProducts,
): Promise<number> {
  const storage = getStorage();
  let added = 0;
  for (const product of products) {
    if (!product.asset) continue;
    const key = product.asset.storageKey;
    let size = (await storage.stat('private', key))?.sizeBytes;
    if (size === undefined) {
      const pdf = await placeholderPdf(product.name.id);
      await storage.put({
        visibility: 'private',
        key,
        body: pdf,
        contentLength: pdf.length,
        contentType: 'application/pdf',
      });
      size = pdf.length;
      added += 1;
    }
    await prisma.digitalAsset.updateMany({
      where: { storageKey: key },
      data: { sizeBytes: BigInt(size) },
    });
  }
  return added;
}

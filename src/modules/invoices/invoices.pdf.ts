import PDFDocument from 'pdfkit';

import { brand } from '@/config/brand';
import type { OrderSummary } from '@/modules/orders/orders.summary';
import type { StoreProfile } from '@/modules/settings/settings.service';

import { invoiceContent } from './invoices.content';

const MARGIN = 50;
const MUTED = '#71717a';
/** Column x positions and widths: item, quantity, price, amount. */
const COLUMNS = [
  { x: MARGIN, width: 245, align: 'left' },
  { x: 300, width: 40, align: 'right' },
  { x: 345, width: 95, align: 'right' },
  { x: 445, width: 100, align: 'right' },
] as const;

/** The order's invoice as an A4 PDF in the order's language, from the store in the profile. */
export function renderInvoice(order: OrderSummary, store: StoreProfile): Promise<Buffer> {
  const content = invoiceContent(order, store);
  const doc = new PDFDocument({
    size: 'A4',
    margin: MARGIN,
    lang: content.locale,
    info: {
      Title: `${content.title} ${order.number}`,
      Author: store.name,
      CreationDate: order.paidAt ?? order.createdAt,
    },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const right = doc.page.width - MARGIN;
  doc
    .font('Helvetica-Bold')
    .fontSize(20)
    .fillColor(brand.primaryColor)
    .text(store.name, MARGIN, MARGIN);
  doc
    .fontSize(16)
    .fillColor('#18181b')
    .text(content.title, MARGIN, MARGIN + 2, { align: 'right' });

  let y = MARGIN + 50;
  for (const [label, value] of content.facts) {
    doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(label, MARGIN, y, { width: 120 });
    doc
      .font('Helvetica-Bold')
      .fillColor('#18181b')
      .text(value, MARGIN + 120, y);
    y += 16;
  }

  y += 14;
  content.parties.forEach((party, index) => {
    const x = MARGIN + index * 250;
    doc.font('Helvetica-Bold').fontSize(10).fillColor(MUTED).text(party.title, x, y);
    doc
      .font('Helvetica')
      .fillColor('#18181b')
      .text(party.lines.join('\n'), x, y + 14, { width: 230 });
  });
  y += 100;

  const row = (cells: readonly string[], bold = false) => {
    doc
      .font(bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(10)
      .fillColor('#18181b');
    const heights = cells.map((cell, index) => {
      const column = COLUMNS[index] ?? COLUMNS[0];
      return doc.heightOfString(cell, { width: column.width });
    });
    cells.forEach((cell, index) => {
      const column = COLUMNS[index] ?? COLUMNS[0];
      doc.text(cell, column.x, y, { width: column.width, align: column.align });
    });
    y += Math.max(...heights) + 8;
    doc
      .moveTo(MARGIN, y - 4)
      .lineTo(right, y - 4)
      .strokeColor('#e4e4e7')
      .stroke();
  };

  row(content.columns, true);
  for (const cells of content.rows) {
    if (y > doc.page.height - 150) {
      doc.addPage();
      y = MARGIN;
    }
    row(cells);
  }

  y += 6;
  content.totals.forEach(([label, amount], index) => {
    const last = index === content.totals.length - 1;
    doc
      .font(last ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(last ? 12 : 10)
      .fillColor('#18181b');
    doc.text(label, 300, y, { width: 140, align: 'right' });
    doc.text(amount, 445, y, { width: 100, align: 'right' });
    y += last ? 20 : 16;
  });

  doc.font('Helvetica').fontSize(9).fillColor(MUTED);
  doc.text(content.footer.join('\n'), MARGIN, doc.page.height - MARGIN - 30, {
    width: right - MARGIN,
    align: 'center',
  });
  doc.end();
  return done;
}

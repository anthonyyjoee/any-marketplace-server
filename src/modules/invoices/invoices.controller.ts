import type { Request, Response } from 'express';

import { signedInUser } from '@/lib/auth/middleware';
import type { ValidatedRequest } from '@/lib/validate';

import type { invoiceParams } from './invoices.schemas';
import { getCustomerInvoice } from './invoices.service';

type InvoiceRequest = ValidatedRequest<{ params: typeof invoiceParams }>;

export async function downloadInvoice(req: Request, res: Response): Promise<void> {
  const { params } = req as unknown as InvoiceRequest;
  const { filename, pdf } = await getCustomerInvoice(signedInUser(req).id, params.number);
  res
    .set({
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="${filename}"`,
      'cache-control': 'private, no-store',
    })
    .send(pdf);
}

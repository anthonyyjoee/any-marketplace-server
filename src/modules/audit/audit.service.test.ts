import { describe, expect, it, vi } from 'vitest';

import type { Transaction } from '@/lib/db';

import { recordAudit } from './audit.service';

const repository = vi.hoisted(() => ({ insertAuditLog: vi.fn() }));
vi.mock('./audit.repository', () => repository);

describe('recordAudit', () => {
  it('writes the entry with the transaction it is given', async () => {
    const tx = {} as Transaction;
    const entry = {
      actorId: null,
      entity: 'product_variant',
      entityId: '9d1e8f2a-3b4c-4d5e-8f6a-7b8c9d0e1f2a',
      action: 'stock.update',
      before: { stock: 10 },
      after: { stock: 12 },
    } as const;

    await recordAudit(tx, entry);

    expect(repository.insertAuditLog).toHaveBeenCalledWith(tx, entry);
  });
});

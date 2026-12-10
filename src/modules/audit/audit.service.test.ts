import { describe, expect, it, vi } from 'vitest';

import type { Transaction } from '@/lib/db';

import { getAuditTrail, recordAudit } from './audit.service';

const repository = vi.hoisted(() => ({ insertAuditLog: vi.fn(), findAuditTrail: vi.fn() }));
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

describe('getAuditTrail', () => {
  it('gives each change with its values, who made it and when', async () => {
    const at = new Date('2026-12-10T03:00:00Z');
    repository.findAuditTrail.mockResolvedValue([
      {
        id: 'a',
        action: 'status.update',
        before: { status: 'pending_payment' },
        after: { status: 'paid' },
        createdAt: at,
        actor: null,
      },
      {
        id: 'b',
        action: 'status.update',
        before: null,
        after: ['not', 'an', 'object'],
        createdAt: at,
        actor: { id: 'admin-1', name: 'Sari' },
      },
    ]);

    const trail = await getAuditTrail('order', 'order-1');

    expect(repository.findAuditTrail).toHaveBeenCalledWith('order', 'order-1');
    expect(trail).toEqual([
      {
        action: 'status.update',
        before: { status: 'pending_payment' },
        after: { status: 'paid' },
        actor: null,
        at,
      },
      {
        action: 'status.update',
        before: null,
        after: null,
        actor: { id: 'admin-1', name: 'Sari' },
        at,
      },
    ]);
  });
});

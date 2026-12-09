import type { PaymentProvider } from '@/generated/prisma/client';
import type { Transaction } from '@/lib/db';

export type WebhookEventKey = { provider: PaymentProvider; eventId: string; type: string };

/**
 * Records the event, or finds it when it was recorded before, and locks its row until the
 * transaction ends: a second delivery arriving meanwhile waits, then sees it processed.
 */
export async function claimWebhookEvent(
  tx: Transaction,
  { provider, eventId, type }: WebhookEventKey,
): Promise<{ id: string; processedAt: Date | null }> {
  const [row] = await tx.$queryRaw<{ id: string; processed_at: Date | null }[]>`
    INSERT INTO webhook_events (id, provider, event_id, type)
    VALUES (gen_random_uuid(), ${provider}::payment_provider, ${eventId}, ${type})
    ON CONFLICT (provider, event_id) DO UPDATE SET type = EXCLUDED.type
    RETURNING id, processed_at`;
  if (!row) throw new Error('webhook event not recorded');
  return { id: row.id, processedAt: row.processed_at };
}

export async function markWebhookEventProcessed(
  tx: Transaction,
  id: string,
  at: Date,
): Promise<void> {
  await tx.webhookEvent.update({ where: { id }, data: { processedAt: at } });
}

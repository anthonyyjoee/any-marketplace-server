import { enqueue } from '@/jobs/queue';
import type { Transaction } from '@/lib/db';
import { logger } from '@/lib/logger';
import { getOrderSummary } from '@/modules/orders/orders.summary';
import { getStoreSettings } from '@/modules/settings/settings.service';
import { getEmail } from '@/providers/email/email';

import { ORDER_EMAIL_BUILDERS } from './emails.orders';
import { EMAIL_QUEUE } from './emails.schemas';
import type { OrderEmail, QueuedEmail } from './emails.schemas';

/**
 * Queues an email about an order, sent in the background and retried while the provider fails.
 * Pass the transaction of the change it tells about, so it's sent if and only if that is saved.
 */
export async function queueOrderEmail(
  template: OrderEmail,
  orderId: string,
  tx?: Transaction,
): Promise<void> {
  await enqueue(EMAIL_QUEUE, { template, orderId }, { tx });
}

/**
 * Writes a queued email from the order as it is now and sends it; an email that no longer
 * applies (the order moved on) is skipped. The job id keeps a retry from sending it twice.
 */
export async function sendQueuedEmail(
  { template, orderId }: QueuedEmail,
  jobId: string,
): Promise<void> {
  const [order, { profile, emailSender }] = await Promise.all([
    getOrderSummary(orderId),
    getStoreSettings(),
  ]);
  const emails = order ? await ORDER_EMAIL_BUILDERS[template](order, profile) : [];
  if (emails.length === 0) {
    logger.info({ template, order: order?.number }, 'email no longer applies: not sent');
    return;
  }
  for (const { key, message } of emails) {
    const { id } = await getEmail().send(
      { replyTo: emailSender.replyTo ?? profile.email, fromName: emailSender.name, ...message },
      { idempotencyKey: `email-${jobId}-${key}` },
    );
    logger.info({ emailId: id, template, order: order?.number }, 'email sent');
  }
}

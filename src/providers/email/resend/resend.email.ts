import type { EmailMessage, EmailProvider } from '../email.provider';
import { EmailProviderError } from '../email.provider';
import { errorSchema, sentSchema } from './resend.schemas';

export const RESEND_BASE_URL = 'https://api.resend.com';

const TIMEOUT_MS = 10_000;

export type ResendConfig = {
  apiKey: string;
  /** `Store <orders@domain>`, on a domain verified in Resend. */
  from: string;
  baseUrl?: string;
  /** For tests; defaults to the global fetch. */
  fetch?: typeof fetch;
};

/** `orders@domain` out of `Store <orders@domain>`. */
export function addressOf(from: string): string {
  return /<([^<>]+)>$/.exec(from)?.[1] ?? from;
}

function emailBody(from: string, message: EmailMessage) {
  return {
    from: message.fromName ? `"${message.fromName}" <${addressOf(from)}>` : from,
    to: message.to,
    subject: message.subject,
    html: message.html,
    text: message.text,
    ...(message.replyTo && { reply_to: message.replyTo }),
    ...(message.attachments?.length && {
      attachments: message.attachments.map(({ filename, content }) => ({
        filename,
        content: content.toString('base64'),
      })),
    }),
  };
}

/** Email through Resend's API (https://resend.com/docs/api-reference/emails/send-email). */
export function createResendEmail(config: ResendConfig): EmailProvider {
  const fetchFn = config.fetch ?? fetch;
  const baseUrl = config.baseUrl ?? RESEND_BASE_URL;

  return {
    name: 'resend',
    senderAddress: addressOf(config.from),
    async send(message, { idempotencyKey }) {
      let response: Response;
      try {
        response = await fetchFn(`${baseUrl}/emails`, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${config.apiKey}`,
            'content-type': 'application/json',
            // Resend sends an email once per key for 24 hours, however often it is posted.
            'idempotency-key': idempotencyKey,
          },
          body: JSON.stringify(emailBody(config.from, message)),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (error) {
        throw new EmailProviderError(`Resend unreachable: ${(error as Error).name}`);
      }
      const json: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const error = errorSchema.safeParse(json).data;
        const reason = error ? `${error.name}: ${error.message}` : 'no message';
        throw new EmailProviderError(`Resend ${response.status} ${reason}`, response.status);
      }
      const sent = sentSchema.safeParse(json);
      if (!sent.success) throw new EmailProviderError('Resend: unexpected response');
      return sent.data;
    },
  };
}

export type EmailAttachment = {
  filename: string;
  content: Buffer;
};

export type EmailMessage = {
  to: string[];
  subject: string;
  html: string;
  /** The plain-text part, for mail apps that don't show HTML and for spam filters. */
  text: string;
  replyTo?: string;
  /** The name inboxes show it from; the address is always the provider's own. */
  fromName?: string;
  attachments?: EmailAttachment[];
};

export type SendOptions = {
  /** The same key for every attempt at one email, so a retry never sends it twice. */
  idempotencyKey: string;
};

/** Sends transactional email through an outside service (NTF-1). Only this talks to Resend. */
export type EmailProvider = {
  name: 'resend' | 'fake';
  /** The address emails go from; null when none are really sent. */
  senderAddress: string | null;
  send(message: EmailMessage, options: SendOptions): Promise<{ id: string }>;
};

/** The provider failed or refused the email. */
export class EmailProviderError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'EmailProviderError';
  }
}

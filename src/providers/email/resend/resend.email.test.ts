import { describe, expect, it, vi } from 'vitest';

import type { EmailMessage } from '../email.provider';
import { EmailProviderError } from '../email.provider';
import { addressOf, createResendEmail } from './resend.email';

/** What Resend answered on 2026-12-10, sending and refusing an unverified sender. */
const RECORDED_SENT = { id: '01a25bfb-3af8-7163-9d38-f6bf289ed535' };
const RECORDED_UNVERIFIED = {
  message:
    'The unverified-domain.example domain is not verified. Please, add and verify your domain on https://resend.com/domains',
  name: 'validation_error',
  statusCode: 403,
};

const message: EmailMessage = {
  to: ['buyer@example.com'],
  subject: 'Pesanan INV-20261210-0001',
  html: '<p>Terima kasih</p>',
  text: 'Terima kasih',
};

function answer(status: number, body: unknown) {
  return vi.fn<typeof fetch>(() => Promise.resolve(Response.json(body, { status })));
}

function resendWith(fetchFn: typeof fetch) {
  return createResendEmail({
    apiKey: 're_test',
    from: 'Toko <orders@toko.example>',
    fetch: fetchFn,
  });
}

describe('Resend send', () => {
  it('posts the email with the sender and an idempotency key', async () => {
    const fetchFn = answer(200, RECORDED_SENT);

    const sent = await resendWith(fetchFn).send(message, { idempotencyKey: 'job-1' });

    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init?.headers).toMatchObject({
      authorization: 'Bearer re_test',
      'idempotency-key': 'job-1',
    });
    expect(JSON.parse(init?.body as string)).toEqual({
      from: 'Toko <orders@toko.example>',
      to: ['buyer@example.com'],
      subject: 'Pesanan INV-20261210-0001',
      html: '<p>Terima kasih</p>',
      text: 'Terima kasih',
    });
    expect(sent).toEqual(RECORDED_SENT);
  });

  it('sends attachments base64-encoded, and a reply-to address', async () => {
    const fetchFn = answer(200, RECORDED_SENT);

    await resendWith(fetchFn).send(
      {
        ...message,
        replyTo: 'halo@toko.example',
        attachments: [{ filename: 'INV-1.pdf', content: Buffer.from('%PDF') }],
      },
      { idempotencyKey: 'job-1' },
    );

    expect(JSON.parse(fetchFn.mock.calls[0]?.[1]?.body as string)).toMatchObject({
      reply_to: 'halo@toko.example',
      attachments: [{ filename: 'INV-1.pdf', content: 'JVBERg==' }],
    });
  });

  it('sends from the store’s name at the configured address', async () => {
    const fetchFn = answer(200, RECORDED_SENT);
    const resend = resendWith(fetchFn);

    await resend.send({ ...message, fromName: 'Kopi Nusantara' }, { idempotencyKey: 'job-1' });

    expect(resend.senderAddress).toBe('orders@toko.example');
    expect(JSON.parse(fetchFn.mock.calls[0]?.[1]?.body as string)).toMatchObject({
      from: '"Kopi Nusantara" <orders@toko.example>',
    });
  });

  it('throws a provider error with what Resend said', async () => {
    const fetchFn = answer(403, RECORDED_UNVERIFIED);

    await expect(resendWith(fetchFn).send(message, { idempotencyKey: 'k' })).rejects.toThrow(
      new EmailProviderError(`Resend 403 validation_error: ${RECORDED_UNVERIFIED.message}`, 403),
    );
  });

  it('throws a provider error when Resend cannot be reached', async () => {
    const fetchFn = vi.fn<typeof fetch>(() => Promise.reject(new TypeError('fetch failed')));

    await expect(resendWith(fetchFn).send(message, { idempotencyKey: 'k' })).rejects.toThrow(
      'Resend unreachable: TypeError',
    );
  });

  it('throws a provider error for an unexpected answer', async () => {
    await expect(
      resendWith(answer(200, { ok: true })).send(message, { idempotencyKey: 'k' }),
    ).rejects.toThrow('unexpected response');
  });
});

describe('addressOf', () => {
  it('takes the address out of a From with a name, or keeps a bare one', () => {
    expect(addressOf('Toko <orders@toko.example>')).toBe('orders@toko.example');
    expect(addressOf('orders@toko.example')).toBe('orders@toko.example');
  });
});

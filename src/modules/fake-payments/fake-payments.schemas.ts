import { z } from 'zod';

/** A fake payment's provider ref, as the fake provider makes them. */
export const fakePaymentParams = z.object({
  ref: z.string().regex(/^fake-[0-9a-f-]{36}$/, 'Not a fake payment'),
});

export type FakePaymentParams = z.infer<typeof fakePaymentParams>;

/** What the page can do with a payment: pay it, or let it lapse as if the invoice expired. */
export const FAKE_PAYMENT_OUTCOMES = ['paid', 'expired'] as const;
export type FakePaymentOutcome = (typeof FAKE_PAYMENT_OUTCOMES)[number];

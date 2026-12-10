import { rupiah } from '@/modules/emails/emails.format';
import { escapeHtml } from '@/modules/emails/emails.layout';

import type { FakePaymentView } from './fake-payments.service';

/**
 * The page's own policy: nothing but its inline styles, and forms that post here and then send
 * the customer back to the store (Chrome checks a form's redirect against `form-action` too).
 */
export function fakePagePolicy(returnUrl: string): string {
  return [
    "default-src 'none'",
    "style-src 'unsafe-inline'",
    `form-action 'self' ${new URL(returnUrl).origin}`,
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

const STYLE = `
  body { font-family: system-ui, sans-serif; background: #f4f4f5; color: #18181b; margin: 0; }
  main { max-width: 26rem; margin: 4rem auto; background: #fff; border-radius: 0.75rem;
    padding: 2rem; box-shadow: 0 1px 3px rgb(0 0 0 / 0.1); }
  h1 { font-size: 1.25rem; margin: 0 0 0.25rem; }
  p { margin: 0.5rem 0; color: #52525b; }
  dl { display: grid; grid-template-columns: auto 1fr; gap: 0.5rem 1rem; margin: 1.5rem 0; }
  dt { color: #71717a; } dd { margin: 0; font-weight: 600; text-align: right; }
  form { display: inline; }
  button { font: inherit; border-radius: 0.5rem; padding: 0.6rem 1rem; cursor: pointer;
    border: 1px solid #d4d4d8; background: #fff; }
  button[value=paid] { background: #18181b; color: #fff; border-color: #18181b; margin-right: 0.5rem; }
  a { color: inherit; }
`;

/** A stand-in for Xendit's payment page: pay or let the payment expire, then back to the store. */
export function renderFakePaymentPage(payment: FakePaymentView): string {
  const ref = escapeHtml(payment.providerRef);
  const actions =
    payment.status === 'pending'
      ? `<form method="post" action="${ref}/settle">
      <button name="outcome" value="paid">Pay</button>
      <button name="outcome" value="expired">Let it expire</button>
    </form>`
      : `<p>This payment is already ${escapeHtml(payment.status)}.
      <a href="${escapeHtml(payment.returnUrl)}">Back to the store</a></p>`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>Test payment ${escapeHtml(payment.orderNumber)}</title>
  <style>${STYLE}</style>
</head>
<body>
  <main>
    <h1>Test payment</h1>
    <p>Local runs only: no money moves. Paying here does what Xendit's callback does.</p>
    <dl>
      <dt>Order</dt><dd>${escapeHtml(payment.orderNumber)}</dd>
      <dt>Amount</dt><dd>${escapeHtml(rupiah(payment.amount))}</dd>
    </dl>
    ${actions}
  </main>
</body>
</html>`;
}

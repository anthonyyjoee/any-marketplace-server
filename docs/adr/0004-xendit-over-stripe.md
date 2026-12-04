# 0004. Xendit instead of Stripe for payments

- **Status:** Accepted
- **Date:** 2026-12-04

## Context

The store sells to customers in Indonesia, who mostly pay with QRIS, bank virtual accounts and e-wallets (GoPay, OVO, DANA, ShopeePay). Stripe doesn't support onboarding Indonesian businesses or these local methods.

## Decision

Use Xendit invoices for payments, behind a `PaymentProvider` interface.

- Checkout creates a Xendit invoice and redirects the customer to its hosted payment page.
- Xendit calls back the API; the callback is checked with the `x-callback-token` header and processed idempotently.
- Until the business is approved, every environment runs in Xendit test mode.
- Nothing outside `src/providers/` imports Xendit code ([how-to](../how-to/add-provider.md)).

## Consequences

- Local payment methods without card-only friction.
- Callbacks must be safe to receive twice and in any order.
- Midtrans can be added later as a second `PaymentProvider` without touching checkout or order code.

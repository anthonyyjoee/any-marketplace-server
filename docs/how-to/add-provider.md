# How to add or change an outside-service provider

Applies to payment (Xendit, later Midtrans), shipping (RajaOngkir), email (Resend) and storage (R2).

1. The interface lives in `src/providers/<kind>/<kind>.provider.ts`. Business code depends only on it.
2. Add the implementation in `src/providers/<kind>/<name>/`:
   - `<name>.<kind>.ts` implements the interface,
   - `<name>.client.ts` wraps HTTP calls (timeouts, retries, error mapping),
   - `<name>.schemas.ts` validates every response and webhook body with zod.
3. Map provider errors to `AppError('PAYMENT_PROVIDER_ERROR' | 'SHIPPING_PROVIDER_ERROR', 502, …)`. Never leak raw provider errors to the client.
4. Add its settings to `src/config/env.ts` and `.env.example`. Select the implementation by env (`PAYMENT_PROVIDER=xendit`).
5. Webhooks: the provider's `parseCallback` checks authenticity (Xendit: `x-callback-token`) and names the event; `src/modules/webhooks/` records the event id in `webhook_events` and applies it in one transaction, so a repeat changes nothing. Add a route there for the new provider. Return 200 quickly; push slow work to a job.
6. Tests use a fake implementation of the interface. Add one recorded-response test per provider call.
7. Use test mode/sandbox keys everywhere except production.

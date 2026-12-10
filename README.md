# any-marketplace-server

REST API for **Any Marketplace**, a bilingual (Bahasa Indonesia / English) online store for an Indonesian business. It sells physical and digital products with variants, and has a full admin back office.

> **Status:** in active development. Setup instructions below apply once the initial project setup has landed.

The storefront and admin dashboard live in the separate `any-marketplace-client` repository.

## Features

- Product catalog with categories, options and variants, physical and digital products, bilingual content
- Guest and account carts, checkout with stock reservation that can't oversell
- Payments through Xendit (QRIS, bank virtual accounts, e-wallets, cards) behind a provider interface
- Shipping rates from RajaOngkir; digital delivery through expiring signed download links and license keys
- Order lifecycle with audit log, refunds, PDF invoices and bilingual transactional email
- Admin API for products, prices, stock, orders, customers, settings and landing-page content

## Tech stack

| Area | Choice |
| --- | --- |
| Runtime | Node.js 24, Express 5, TypeScript (strict, ESM) |
| Data | PostgreSQL on Supabase, Prisma ORM and migrations |
| Auth | Supabase Auth (the API verifies JWTs) |
| Validation and API spec | zod, OpenAPI generated from the same schemas |
| Background jobs | pg-boss |
| Integrations | Xendit, RajaOngkir, Cloudflare R2, Resend |
| Testing | Vitest, Supertest, k6 |
| Hosting | Render (Singapore) |

## Documentation

| Document | Contents |
| --- | --- |
| [API contract](docs/api-contract.md) | Response and error format, data types, pagination, versioning |
| [Conventions](docs/conventions.md) | Architecture, layers, naming, errors, database, auth, tests |
| [Database diagram](docs/erd.svg) | Tables and relations, drawn from `prisma/schema.prisma` (`npm run erd`) |
| [Git workflow](docs/git-workflow.md) | Branches, commits, pull requests, releases |
| [How-to guides](docs/how-to/) | Adding endpoints, migrations, jobs and providers; releasing; database backups |
| [Architecture decisions](docs/adr/) | Why the main technical choices were made |
| [Load test](docs/load-test.md) | Many buyers checking out the last units at once: the store never oversells |

## Getting started

Requirements: Node.js 24 (`nvm use`), npm, and Docker (for the local Supabase stack).

```bash
npm ci
cp .env.example .env
npm run db:start             # local Postgres, Auth and Storage in Docker (db:stop, db:reset)
```

`db:start` prints the local keys. Put `PUBLISHABLE_KEY` into `SUPABASE_PUBLISHABLE_KEY` and `SECRET_KEY` into `SUPABASE_SECRET_KEY` in `.env`, and the storage keys `S3_PROTOCOL_ACCESS_KEY_ID` and `S3_PROTOCOL_ACCESS_KEY_SECRET` into `STORAGE_ACCESS_KEY_ID` and `STORAGE_SECRET_ACCESS_KEY` (run `npx supabase status --output json` to see them again). Then choose `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `DEMO_PASSWORD`. Then:

```bash
npm run db:migrate           # apply Prisma migrations
npm run seed:admin           # create the store owner's admin account
npm run seed:demo            # demo catalog with images and landing page, plus demo logins if DEMO_PASSWORD is set (safe to re-run)
npm run dev                  # http://localhost:4000, API reference at /docs
```

Run `npm run check` (lint, typecheck, unit tests) and `npm run test:int` (integration tests, with the local stack running) before opening a pull request.

Local tools: Supabase Studio at http://127.0.0.1:54323 and the email inbox (sign-up and password-reset mails) at http://127.0.0.1:54324.

## Environment variables

`src/config/env.ts` validates them at start-up and refuses to run if one is missing or invalid. Locally they come from `.env`; on Render they are set per service (see [release](docs/how-to/release.md)).

| Variable | Used by | Local value | Deployed value |
| --- | --- | --- | --- |
| `NODE_ENV` | API | `development` | `production` (set in `render.yaml`) |
| `PORT` | API | `4000` | Set by Render |
| `LOG_LEVEL` | API | `debug` | `info` |
| `CORS_ORIGINS` | API | `http://localhost:3000` | The client's origin(s), comma-separated |
| `DATABASE_URL` | API, migrations | `postgresql://postgres:postgres@127.0.0.1:54322/postgres` | Supabase **Connect → Session pooler** URL (port 5432) |
| `SUPABASE_URL` | API, seeds | `http://127.0.0.1:54321` | Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | API | `PUBLISHABLE_KEY` from `npx supabase status` | Supabase **Project Settings → API Keys** |
| `STORAGE_ENDPOINT` | API | `http://127.0.0.1:54321/storage/v1/s3` | `https://<account id>.r2.cloudflarestorage.com` |
| `STORAGE_REGION` | API | `local` | `auto` (the default) |
| `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY` | API | `S3_PROTOCOL_ACCESS_KEY_ID` and `S3_PROTOCOL_ACCESS_KEY_SECRET` from `npx supabase status --output json` | An R2 API token with Object Read & Write on both buckets |
| `STORAGE_PUBLIC_BUCKET`, `STORAGE_PRIVATE_BUCKET` | API | `images`, `digital-files` | The environment's R2 buckets |
| `STORAGE_PUBLIC_URL` | API | `http://127.0.0.1:54321/storage/v1/object/public/images` | The public bucket's custom domain, `https://images.<domain>` |
| `ENCRYPTION_KEY` | API | Any `openssl rand -base64 32` | A new `openssl rand -base64 32` per environment; never change it once license keys are stored |
| `STORE_REVALIDATE_URL`, `REVALIDATE_SECRET` | API | Empty, unless the store runs too | The site's `https://<domain>/api/revalidate`, and the same secret the store has (`openssl rand -base64 32`) |
| `PAYMENT_PROVIDER`, `XENDIT_SECRET_KEY`, `XENDIT_CALLBACK_TOKEN` | API | `fake` (checkout opens a test page on the API, `/dev/fake-payments/…`, to pay or expire the order), or `xendit` with test-mode keys | `xendit`; the secret key and webhook verification token from **Xendit → Settings → Developers** (test mode until the business is approved) |
| `SHIPPING_PROVIDER`, `RAJAONGKIR_API_KEY` | API | `fake`, or `rajaongkir` with a key | `rajaongkir`; the key from the RajaOngkir dashboard (collaborator.komerce.id) |
| `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM` | API | `fake`, or `resend` with a key and a sender | `resend`; a key from **Resend → API Keys**, and a sender on the store's verified domain, e.g. `Store <orders@domain>` |
| `STORE_URL` | API | Empty (the first of `CORS_ORIGINS`) | The store's address, for links in emails, e.g. `https://<domain>` |
| `API_URL` | API | Empty (`http://localhost:<PORT>`) | Empty on Render (its own address), or the API's custom domain |
| `DEMO_RESET` | API | Empty (off) | `true` only where the public demo runs: every night at 03:30 its orders, carts and audit trail are deleted and the demo catalog, landing page and demo logins' profiles restored (settings and visitors' accounts are kept; passwords aren't reset) |
| `ADMIN_REQUIRE_MFA` | API | Empty (off) | `true` makes every admin route ask for a two-factor (`aal2`) session; turn it on once each admin has added an authenticator app |
| `SENTRY_DSN`, `SENTRY_ENVIRONMENT` | API | Empty (no error reports) | The DSN from **Sentry → Project Settings → Client Keys**; the environment is set in `render.yaml` (`staging`, `production`) |
| `SUPABASE_SECRET_KEY` | Seeds only | `SECRET_KEY` from `npx supabase status` | Only in your shell when seeding; never on Render |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | `seed:admin` | Anything | The store owner's login |
| `DEMO_PASSWORD` | `seed:demo` | Anything (8+ characters) | Password for the demo logins |

In **Xendit → Settings → Webhooks**, set the invoice callback ("Invoices paid") URL and the refund callbacks ("Refund succeeded", "Refund failed") URL to `https://<API>/api/v1/webhooks/xendit`. Refunds use the Payments API, so the secret key needs write access to Refunds. Xendit can't reach `localhost`; to receive callbacks locally, expose the API through a tunnel such as `cloudflared tunnel --url http://localhost:4000`.

Each environment uses its own Supabase project and R2 buckets, so staging and production have different values. The public bucket needs a custom domain (**R2 → bucket → Settings → Custom Domains**) so images are cached by Cloudflare's CDN. The Supabase projects need asymmetric JWT signing keys (**Authentication → JWT Keys**), so the API verifies tokens without calling Supabase.

## Keeping the free services awake

Render's free web services sleep after 15 minutes without traffic, and the first request after that takes up to about a minute. Point a free uptime monitor (for example UptimeRobot or cron-job.org) at `https://<production API>/health` every 10 minutes. Ping production only: the free plan's monthly instance hours cover one always-on service, not two, so staging is left to sleep.

Free Supabase projects pause after a week with no activity; a demo that gets regular visits stays active, and a paused project can be restored from the Supabase dashboard.

## License

[MIT](LICENSE)

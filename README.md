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
| [How-to guides](docs/how-to/) | Adding endpoints, migrations, jobs and providers; releasing |
| [Architecture decisions](docs/adr/) | Why the main technical choices were made |

## Getting started

Requirements: Node.js 24 (`nvm use`), npm, and Docker (for the local Supabase stack).

```bash
npm ci
cp .env.example .env
npm run db:start             # local Postgres + Auth in Docker (db:stop, db:reset)
npm run db:migrate           # apply Prisma migrations
npm run seed:demo            # demo catalog, plus demo logins if DEMO_PASSWORD is set (safe to re-run)
npm run seed:admin           # create the first admin account
npm run dev                  # http://localhost:4000
```

Run `npm run check` (lint, typecheck, unit tests) and `npm run test:int` (integration tests) before opening a pull request.

## License

[MIT](LICENSE)

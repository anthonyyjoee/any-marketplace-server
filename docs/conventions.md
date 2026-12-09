# Server conventions

## Folder layout

```
src/
  modules/
    products/
      products.routes.ts       # Express Router: paths, middleware, validation
      products.controller.ts   # HTTP only: read req, call service, send response
      products.service.ts      # business logic, transactions, audit logs
      products.repository.ts   # Prisma queries only
      products.schemas.ts      # zod schemas for body/query/params/responses
      products.mapper.ts       # DB row -> API shape (BigInt -> number, Localized fields)
      products.test.ts         # unit tests
      products.int.test.ts     # integration tests (Supertest + local DB)
    orders/  cart/  checkout/  categories/  customers/  shipping/  downloads/  content/  settings/  admin-stats/  webhooks/
  providers/
    payment/   payment.provider.ts (interface), xendit/
    shipping/  shipping.provider.ts, rajaongkir/
    email/     email.provider.ts, resend/
    storage/   storage.provider.ts, r2/
  jobs/        # pg-boss setup + one file per job
  lib/
    auth/      # requireAuth, optionalAuth, requireAdmin, JWT verification (JWKS)
    errors/    # AppError, codes.ts, error handler middleware
    db.ts      # Prisma client singleton
    logger.ts  # pino
    validate.ts
    money.ts   # BigInt <-> number helpers
  config/env.ts  # zod-validated environment, the only place that reads process.env
  openapi/       # registry + generator script
  app.ts         # builds the Express app (used by tests)
  server.ts      # starts listening + starts pg-boss
prisma/          # schema.prisma, migrations/, seed scripts
supabase/        # Supabase CLI config (local Postgres, Auth, and Storage standing in for R2)
```

## Layer rules

| Layer | May do | Must not do |
| --- | --- | --- |
| routes | Declare path, auth middleware, `validate()` | Contain logic |
| controller | Read validated input, call one service function, map to response, set status | Query the DB, contain business rules |
| service | Business rules, `prisma.$transaction`, call repositories and other services, write audit logs, throw `AppError` | Touch `req`/`res` |
| repository | Prisma queries for its own module's tables | Contain business rules, call other modules |
| mapper | Convert DB rows to API shapes | Query anything |

A module never imports another module's repository. It calls the other module's service.

## Naming

| Thing | Style | Example |
| --- | --- | --- |
| Files | `<feature>.<role>.ts` | `orders.service.ts` |
| Functions, variables | camelCase | `reserveStock` |
| Types, classes, Prisma models | PascalCase, singular | `Order`, `ProductVariant` |
| Constants, error codes | UPPER_SNAKE | `OUT_OF_STOCK` |
| DB tables and columns | snake_case via `@@map` / `@map` | `order_items.price_snapshot` |
| JSON keys | camelCase | `priceSnapshot` |
| Job names | `domain.action` | `orders.complete-shipped` |
| Env vars | UPPER_SNAKE | `XENDIT_SECRET_KEY` |

## Code style

Rules marked **(lint)** are enforced by ESLint or the TypeScript compiler; the rest are checked in review.

**Reference module:** `src/modules/categories/` is the template. A new module copies its files, layers, mapper, schemas and tests.

### TypeScript

- `strict: true`, ESM (`"type": "module"`). No `any` **(lint)**: use `unknown` and narrow. No non-null `!` unless a comment explains why.
- Request and response types come from zod (`z.infer<typeof schema>`), never hand-written duplicates.
- Exported functions declare their return type **(lint)**.
- No TypeScript `enum` **(lint)**. Use a string union, or an `as const` object when the values are needed at runtime:
  ```ts
  export const ORDER_STATUSES = ['pending_payment', 'paid', 'processing'] as const;
  export type OrderStatus = (typeof ORDER_STATUSES)[number];
  ```
- Type-only imports use `import type` **(lint)**.

### Modules and functions

- Named exports only, no `export default` **(lint)**.
- Top-level functions are `function` declarations; arrow functions are for callbacks and inline use.
- A function does one job and stays under about 40 lines. A file stays under 300 lines **(lint)**; split it by responsibility when it grows.
- Pass an object when a function needs more than 3 parameters: `createOrder({ cart, customer, shipping })`.
- Imports: Node built-ins, then packages, then `@/` (maps to `src/`), then relative **(lint)**. Never reach into another module with a relative path; use `@/modules/<name>/<name>.service`.

### Values

- No magic numbers or strings. Name them in `<feature>.constants.ts`: `export const STOCK_RESERVATION_MINUTES = 30;`.
- Booleans read as questions: `isActive`, `hasStock`, `canRefund`.
- Absent values: Prisma and the API use `null` for empty nullable fields (the key is always present); optional function parameters use `undefined`.
- Money stays `bigint` inside the server and becomes `number` only in mappers (`lib/money.ts`).

### Async

- `async`/`await`, never `.then()` chains. No floating promises **(lint)**: every promise is awaited, returned, or explicitly handed to a job.
- Express 5 forwards rejected promises to the error handler, so no `try/catch` just to call `next(err)`.
- Independent calls run together with `Promise.all`.

### Comments

- Comments explain *why*, not *what*. If code needs a comment to say what it does, rename or split it first.
- Exported service functions with non-obvious rules get a one-line JSDoc (`/** Reserves stock for 30 minutes; throws OUT_OF_STOCK. */`).
- `TODO` comments name an issue: `// TODO(#42): switch to Midtrans refunds`. No bare TODOs.

### Tests

- `describe('<unit>')` with `it('<does something> when <condition>')`, for example `it('throws OUT_OF_STOCK when stock is lower than quantity')`.
- Arrange, act, assert, separated by a blank line. One behaviour per test.
- Test data comes from factories in `test/factories/`, never copy-pasted objects.

## Errors

- Expected failures: `throw new AppError('OUT_OF_STOCK', 409, 'Variant has insufficient stock', { variantId })`.
- Add new codes to `src/lib/errors/codes.ts`; the client translates codes, so the `message` is for developers and in English.
- Unexpected errors return `500 INTERNAL_ERROR` with no stack trace or internals in the response. They are logged with the request id and sent to Sentry.

## Database

- Schema changes only through Prisma migrations ([how-to](how-to/add-migration.md)). Never edit an applied migration.
- Money columns are `BigInt` (whole rupiah). Convert to `number` only in mappers via `lib/money.ts`.
- IDs are UUIDs (`@default(uuid())`), timestamps `@db.Timestamptz` in UTC.
- Multi-step writes (order creation, stock reservation, refunds) run inside one `prisma.$transaction`.
- Stock lives in stock pools (`stock_pools`), which variants of one product can share. It is reserved with a conditional `updateMany` on the pool (`where: { id: stockPoolId, stock: { gte: qty } }`, `qty` counting every line that draws from it); zero rows updated means `OUT_OF_STOCK`.
- Orders store snapshots (name, options, price); never recompute old orders from current products.
- RLS is enabled on every table with no policies, which blocks Supabase's public Data API. The API connects as the `postgres` role (owner of the tables, so RLS doesn't restrict it) through the session pooler.

## Auth

- `optionalAuth` on public routes that behave differently for signed-in users (cart).
- `requireAuth` on `/me/*`; `requireAdmin` on `/admin/*` (checks `profiles.role = 'admin'`).
- Tokens are verified with supabase-js `auth.getClaims()`, which checks the signature locally against the project's JWKS (asymmetric JWT signing keys must be enabled in Supabase). The token's `sub` becomes `req.user.id`, which equals `profiles.id`.

## Logging

- Use `req.log` (pino, with request id) in request code and `logger` elsewhere.
- Never log: access tokens, passwords, Xendit callback tokens, license keys, signed URLs, full addresses or phone numbers.

## Tests

- Unit tests (`*.test.ts`) for services and mappers, with providers replaced by fakes.
- Integration tests (`*.int.test.ts`) call the app through Supertest against the local Supabase database, reset between files.
- Must-have scenarios: stock can't go below zero under concurrent checkouts; a repeated Xendit callback is processed once; an expired invoice releases stock; a non-admin gets 403 on admin routes.
- Unit coverage (thresholds in `vitest.config.ts`) measures services, mappers and `lib`; repositories, controllers and routes are covered by the integration tests instead.
- `npm run check` (lint + typecheck + unit) must pass before a PR; CI also runs `npm run test:int`.

## Formatting and lint

Prettier (`printWidth: 100`, otherwise defaults) formats all code. ESLint (typescript-eslint recommended + import order) catches mistakes. Both run on changed files before each commit (lint-staged) and on the whole project in CI.

## Git

Full rules: [git-workflow.md](git-workflow.md).
In short: one branch per deliverable, Conventional Commits that are atomic and green, PR into `main` with CI passing, "Rebase and merge". Server API changes ship before the client uses them.

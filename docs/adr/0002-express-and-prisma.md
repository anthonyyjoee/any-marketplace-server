# 0002. Express and Prisma for the API

- **Status:** Accepted
- **Date:** 2026-12-04

## Context

The API needs a small, well-known HTTP framework and a typed way to work with PostgreSQL, including migrations and transactions for checkout and stock changes. Options considered for data access were Prisma, Sequelize and plain SQL with a query builder.

## Decision

Use Express 5 with TypeScript (strict, ESM) for HTTP, and Prisma as the ORM and migration tool.

- Express 5 handles rejected promises in route handlers, so async errors reach the error middleware without wrappers.
- Prisma generates types from the schema, has first-class migrations, and supports interactive transactions and raw SQL where needed (for example conditional stock updates).
- Sequelize was rejected: its TypeScript support is weaker and its model definitions duplicate the database schema.

## Consequences

- `prisma/schema.prisma` is the source of truth for tables; every change goes through a migration ([how-to](../how-to/add-migration.md)).
- Money columns use `BigInt` (whole rupiah), which needs explicit JSON serialization.
- Supabase-specific SQL (row-level security, the `auth` schema) goes into hand-edited migrations.
- Prisma connects through the Supabase session pooler (port 5432), which supports migrations and prepared statements.

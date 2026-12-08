# How to change the database schema

Prisma owns all schema changes. The Supabase CLI only runs Postgres, Auth and Storage locally.

1. Start the local stack: `npm run db:start`.
2. Edit `prisma/schema.prisma`:
   - model names PascalCase singular, `@@map("snake_case_plural")`;
   - field names camelCase with `@map("snake_case")`;
   - money as `BigInt`, timestamps `@db.Timestamptz`, ids `String @id @default(uuid()) @db.Uuid`.
3. Create the migration: `npm run db:migrate -- --name add_order_notes --create-only` (runs `prisma migrate dev`, then `prisma generate`). Drop `--create-only` when there is nothing to add by hand.
4. Open the generated SQL in `prisma/migrations/…/migration.sql` and read it. Add by hand anything Prisma can't express:
   - `ALTER TABLE … ENABLE ROW LEVEL SECURITY;` for every new table (no policies);
   - triggers on `auth.users` (for example the profile-on-signup trigger). Never add a foreign key to `auth.users`:
     Prisma refuses references into schemas it doesn't manage, so link rows to auth users with triggers instead.
     Prisma checks migrations against a temporary shadow database that has no `auth` schema; the first migration
     creates a stand-in `auth.users` there (and only there), so later migrations can use it as is;
   - data backfills.

   Then apply it with `npm run db:migrate`.
5. Never edit a migration that has already been applied to staging or production. Make a new one.
6. For a column that becomes required on a table with data: add it nullable → backfill → make it required, in separate migrations.
7. Run `npm run check && npm run test:int`, and `npm run erd` to redraw `docs/erd.svg`.
8. Deploys run `prisma migrate deploy` automatically before the new version starts serving (see [release](release.md)).

Destructive changes (dropping a column or table) go in their own PR, after the code that used them is already gone.

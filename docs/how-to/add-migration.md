# How to change the database schema

Prisma owns all schema changes. The Supabase CLI only runs Postgres and Auth locally.

1. Start the local stack: `npx supabase start`.
2. Edit `prisma/schema.prisma`:
   - model names PascalCase singular, `@@map("snake_case_plural")`;
   - field names camelCase with `@map("snake_case")`;
   - money as `BigInt`, timestamps `@db.Timestamptz`, ids `String @id @default(uuid()) @db.Uuid`.
3. Create the migration: `npm run db:migrate -- --name add_order_notes` (runs `prisma migrate dev`).
4. Open the generated SQL in `prisma/migrations/…/migration.sql` and read it. Add by hand anything Prisma can't express:
   - `ALTER TABLE … ENABLE ROW LEVEL SECURITY;` for every new table (no policies);
   - foreign keys to `auth.users` and triggers on it (for example the profile-on-signup trigger). Wrap them in
     `DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'auth') THEN … END IF; END $$;`
     because Prisma checks migrations against a temporary shadow database that has no `auth` schema;
   - data backfills.
5. Never edit a migration that has already been applied to staging or production. Make a new one.
6. For a column that becomes required on a table with data: add it nullable → backfill → make it required, in separate migrations.
7. Run `npm run check && npm run test:int`.
8. Deploys run `prisma migrate deploy` automatically before the new version starts serving (see [release](release.md)).

Destructive changes (dropping a column or table) go in their own PR, after the code that used them is already gone.

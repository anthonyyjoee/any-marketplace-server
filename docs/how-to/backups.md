# Database backups

Every night at 02:00 (Asia/Jakarta) the **Database backup** workflow (`.github/workflows/backup.yml`)
runs `npm run backup`: a `pg_dump` of production's `public` (the store) and `auth` (Supabase
accounts) schemas, in pg_dump's compressed custom format, uploaded to a private R2 bucket as
`db/<YYYY-MM-DD>.dump`. Backups older than 7 days are deleted after a successful upload, so a
failing night never removes the last good ones. Files (images, digital products) are in R2
already and are not part of the backup.

## Setup

1. In Cloudflare: create a private bucket (for example `any-marketplace-backups`) and an R2 API
   token with **Object Read & Write** on that bucket only.
2. In GitHub: **Settings → Secrets and variables → Actions**, add:

   | Secret | Value |
   | --- | --- |
   | `BACKUP_DATABASE_URL` | Production's **session pooler** or direct connection string (**Supabase → Connect**); not the transaction pooler |
   | `BACKUP_STORAGE_ENDPOINT` | `https://<account id>.r2.cloudflarestorage.com` |
   | `BACKUP_STORAGE_ACCESS_KEY_ID`, `BACKUP_STORAGE_SECRET_ACCESS_KEY` | The token's S3 credentials |
   | `BACKUP_BUCKET` | The bucket's name |

3. Run the workflow once by hand (**Actions → Database backup → Run workflow**) and check the
   bucket has today's file.

Until the secrets are set, the workflow finishes with a notice and does nothing. When a
scheduled run fails, GitHub emails whoever last changed the workflow's schedule. GitHub also
pauses scheduled workflows in a public repository after 60 days without commits; re-enable it
under **Actions** if that happens.

## Restore

Restore into a **new, empty Supabase project** (for a test restore, or to replace a broken one),
with `pg_restore` 17 or newer. `DATABASE_URL` below is that project's session-pooler connection.

1. Download the backup from the bucket (R2 dashboard, or any S3 client).
2. Accounts first, before the store's tables exist, so no profile is created twice:

   ```sh
   pg_restore --data-only --no-owner --schema=auth --table=users --table=identities \
     --dbname="$DATABASE_URL" db-2026-12-11.dump
   ```

3. The store: tables, data, functions and the migration history, so `prisma migrate deploy`
   carries on from there:

   ```sh
   pg_restore --no-owner --no-privileges --schema=public --dbname="$DATABASE_URL" db-2026-12-11.dump
   ```

4. The two triggers on `auth.users` that keep `profiles` in step with accounts (they belong to the
   `auth` schema, so step 3 doesn't restore them):

   ```sh
   pg_restore -l db-2026-12-11.dump | grep 'TRIGGER auth' > triggers.list
   pg_restore --no-owner -L triggers.list --dbname="$DATABASE_URL" db-2026-12-11.dump
   ```

5. Point the API at the project, then check `GET /health`, sign in as the admin, open a recent
   order, and sign up a new customer (its profile must appear).

Steps 3 and 4 were checked against a copy of the local database: every table's rows came back,
and a new account got its profile.

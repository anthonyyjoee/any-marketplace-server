# How to release the server

| Environment | Database and auth | Payments | Deploys |
| --- | --- | --- | --- |
| Local | Supabase CLI (`npm run db:start`) | The fake provider's test page, or Xendit test keys with callbacks through a tunnel such as ngrok | `npm run dev` |
| Staging | Supabase project `staging` | Xendit test mode | Automatically from `main` |
| Production | Supabase project `production` | Xendit test mode until the business is approved | From a release tag |

## Staging

1. Merge the PR into `main` (CI green: lint, typecheck, unit and integration tests, `openapi.json` up to date).
2. Render deploys `main` to the staging service once CI has passed on the commit (both services are defined in `render.yaml`):
   - build command: `npm ci --include=dev && npm run build` (Render sets `NODE_ENV=production`, which would skip the build tools);
   - start command: `npx prisma migrate deploy && npm start` (Render's free plan has no pre-deploy step, so migrations run before the server starts).
3. Smoke test staging: `GET /health`, sign in, add to cart, check out with a Xendit test payment, and confirm the order becomes `paid`.

## Production

1. release-please keeps a release PR open (`chore(main): release x.y.z`) with the version bump and `CHANGELOG.md` built from the commits.
2. Merging it creates the tag `vx.y.z` and a GitHub Release.
3. The release workflow calls the production service's Render deploy hook (secret `RENDER_DEPLOY_HOOK_PRODUCTION`; without it the step is skipped with a notice). Auto-deploy is off on that service, so only releases reach production.
4. Smoke test production the same way as staging.
5. If `openapi.json` changed, regenerate the client's types (client repo: `docs/how-to/call-the-api.md`).

## Rollback

- Use **Rollback** on the previous deploy in the Render dashboard.
- Migrations are forward-only. A bad migration is fixed with a new migration, never by editing or reverting the applied one.

## Configuration

Environment variables are set per service in the Render dashboard, never in the repo. `.env.example` lists every variable with a placeholder, and `src/config/env.ts` refuses to start if one is missing or invalid.

## First-time setup

1. In Render: **New → Blueprint**, pick this repository. Render reads `render.yaml` and asks for the variables marked `sync: false` for each service (values in [environment setup](../../README.md#environment-variables)).
2. Copy the production service's deploy hook (**Settings → Deploy Hook**) into the repository secret `RENDER_DEPLOY_HOOK_PRODUCTION`.
3. Run `npm run seed:admin` once against each database to create the store owner's account.
4. Send Supabase Auth's emails (sign-up verification, password reset) through Resend, in the customer's language. In each Supabase project, under **Authentication**:
   - **Emails → SMTP Settings**: enable custom SMTP with host `smtp.resend.com`, port `465`, username `resend`, a Resend API key as the password, and the same sender as `EMAIL_FROM`. Without it, Supabase sends only a few emails an hour, and only to the project's team.
   - **Emails → Templates**: for **Confirm signup** and **Reset password**, copy the subject from `supabase/config.jsonc` and the body from `supabase/templates/confirmation.html` and `recovery.html`.
   - **Sign In / Providers → Email**: turn on **Confirm email**.
   - **URL Configuration**: the site URL is the store (`https://<domain>`), and the redirect URLs include `https://<domain>/**`.

5. Set up the nightly database backup of production ([backups](backups.md)).
6. Set the repository variable `KEEP_ALIVE_URL` (**Settings → Secrets and variables → Actions → Variables**) to the production API's URL, so the keep-alive workflow keeps it awake during the day ([ADR 0006](../adr/0006-render-and-cloudflare-hosting.md)). Don't add staging: the free plan's hours don't cover both.

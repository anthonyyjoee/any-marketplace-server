# 0006. Render for the API, Cloudflare for the storefront

- **Status:** Accepted
- **Date:** 2026-12-04

## Context

The project is a portfolio deployment with low traffic, so free tiers matter, but it should still use realistic production setups: separate staging and production, automatic deploys and object storage for images and digital files.

## Decision

- **API:** Render web services (Singapore), one for staging (auto-deploys `main`) and one for production (deployed by the release workflow through a deploy hook). Migrations run in the start command because the free plan has no pre-deploy step.
- **Frontend:** Cloudflare Workers through the OpenNext adapter (in the client repository).
- **Files:** Cloudflare R2 for product images (public bucket) and digital products (private bucket, signed download URLs).
- **Email:** Resend for transactional email.

## Consequences

- Render's free plan stops a service after 15 minutes without requests, so the first request can take up to about a minute, and pg-boss jobs don't run while it sleeps. A scheduled workflow (`.github/workflows/keep-alive.yml`) pings production's `/health`.
- The free plan gives 750 instance hours a month per workspace, and an awake service spends them whether it is busy or not; past the limit Render suspends every free service until the next month. Keeping production awake all day would use about 744 of them, so the ping runs only from 06:00 to 24:00 in Jakarta and around the nightly jobs (about 600 hours a month, counting the 15 minutes before it stops). Staging isn't pinged: it sleeps between uses and spends the rest. Jobs catch up on their next run instead of relying on every scheduled time ([add a background job](../how-to/add-background-job.md)).
- GitHub may start scheduled workflows several minutes late, and it turns them off in a repository with no activity for 60 days; re-enable the workflow from the Actions tab if that happens.
- R2 has no egress fees, which suits image-heavy pages.
- Moving to a paid Render plan later only changes the plan, not the code.

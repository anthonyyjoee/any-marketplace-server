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

- Render's free plan sleeps after inactivity, so the first request can take up to about a minute; a scheduled keep-alive ping keeps staging and production warm.
- R2 has no egress fees, which suits image-heavy pages.
- Moving to a paid Render plan later only changes the plan, not the code.

# 0001. Separate client and server repositories

- **Status:** Accepted
- **Date:** 2026-12-04

## Context

The project has a Next.js storefront and admin dashboard, and an Express API. They are deployed to different platforms (Cloudflare Workers and Render), have different dependencies and release independently. A monorepo would share tooling, but it would also tie their CI, versions and deploys together.

## Decision

Keep the API (`any-marketplace-server`) and the frontend (`any-marketplace-client`) in separate repositories. The only shared artifact is the API contract: the server generates `openapi.json` from its zod schemas, and the client generates TypeScript types from that file.

## Consequences

- Each repository has its own CI, versions, changelog and deploy pipeline.
- The client can't import server code, so the OpenAPI file is the single source of truth for request and response shapes.
- API changes ship server first and must stay backward-compatible until the client has updated (see [API contract](../api-contract.md)).
- Tooling (lint rules, commit rules, workflow docs) is duplicated and must be kept in step by hand.

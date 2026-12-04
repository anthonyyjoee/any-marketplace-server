# 0003. Supabase for Postgres and authentication

- **Status:** Accepted
- **Date:** 2026-12-04

## Context

The store needs a managed PostgreSQL database and customer and admin sign-in (email and password, password reset, email verification). Building auth in the API means storing passwords, handling sessions and sending auth emails, which is a large and risky surface for a small team.

## Decision

Use Supabase for both PostgreSQL and authentication.

- The client signs users in with Supabase Auth and sends the access token to the API as `Authorization: Bearer <jwt>`.
- The API never handles passwords or sessions. It verifies the JWT against the project's signing keys (`auth.getClaims()`, JWKS) and loads the user's profile and role from its own `profiles` table.
- Admins are regular Supabase users whose profile has the `admin` role; the first one is created by a seed script.
- Tables in the `public` schema have row-level security enabled with no policies, so they can't be read through Supabase's public API; only the API's database connection can reach them.

## Consequences

- One provider for data and auth; the local stack runs with the Supabase CLI (Docker).
- The free plan pauses inactive projects, which is acceptable for a portfolio deployment.
- Moving off Supabase later means replacing JWT verification and migrating users, but the data is plain Postgres.

# API contract

Rules every endpoint follows. The client relies on them, so changing one is a breaking change.

## Basics

- Base URL: `https://api.<domain>/api/v1` (local: `http://localhost:4000/api/v1`). The API runs on a subdomain of the site so the guest-cart cookie is same-site.
- JSON in and out, UTF-8. JSON keys are camelCase.
- `openapi.json` in this repo is generated from the zod schemas and is the contract the client builds its types from.

## Success responses

```json
{ "data": { "id": "…", "name": "Kopi Gayo" } }
```

Lists add `meta`:

```json
{
  "data": [ … ],
  "meta": { "page": 1, "pageSize": 20, "total": 134, "totalPages": 7 }
}
```

`204 No Content` for deletes and actions with nothing to return.

## Error responses

```json
{
  "error": {
    "code": "OUT_OF_STOCK",
    "message": "Variant has insufficient stock",
    "details": { "variantId": "…" }
  }
}
```

| HTTP | When | Example codes |
| --- | --- | --- |
| 400 | Input fails validation | `VALIDATION_ERROR` (details = list of `{ path, message }`) |
| 401 | Missing or invalid token | `UNAUTHENTICATED` |
| 403 | Signed in but not allowed | `FORBIDDEN` |
| 404 | Resource doesn't exist (or isn't visible to this user) | `NOT_FOUND` |
| 409 | Conflicts with current state | `OUT_OF_STOCK`, `INVALID_STATUS_TRANSITION`, `CART_EMPTY` |
| 413 | Request body is too large | `PAYLOAD_TOO_LARGE` |
| 415 | Uploaded file isn't an accepted type | `UNSUPPORTED_MEDIA_TYPE` |
| 429 | Rate limited (`Retry-After` header says when to retry) | `RATE_LIMITED` |
| 502 | An outside service failed | `PAYMENT_PROVIDER_ERROR`, `SHIPPING_PROVIDER_ERROR` |
| 500 | Bug | `INTERNAL_ERROR` |

The client shows users a translated message based on `code`, never `message`. Every code is listed in `src/lib/errors/codes.ts`.

## Data types

| Type | Format | Example |
| --- | --- | --- |
| Money | Integer number, whole rupiah, no tax | `150000` |
| Dates | ISO 8601 string in UTC | `"2026-12-04T03:15:00.000Z"` |
| IDs | UUID string | `"7c9e…"` |
| Order number | String | `"INV-20261204-0001"` |
| Localized text (admin) | Object with both locales | `{ "id": "Kopi", "en": "Coffee" }` |
| Localized text (store) | Plain string in the requested locale | `"Kopi"` |
| Phone | E.164 | `"+6281234567890"` |
| Weight | Integer grams | `500` |
| Image | Base URL without a size or extension | `"https://images.<domain>/uploads/7c9e…"` |

Every image is stored as WebP at 320, 640, 960 and 1280 px wide (never wider than the original) at `<url>-<width>.webp`, for example `https://images.<domain>/uploads/7c9e…-640.webp`. The client's `next/image` loader picks the width; the API never returns one URL per size.

Storefront endpoints take `?locale=id|en` (default `id`) and return resolved strings. Admin endpoints return and accept `Localized` objects.

## Pagination, sorting, filtering

- `?page=1&pageSize=20` (max 100).
- `?sort=createdAt:desc` (allowed fields listed per endpoint).
- Filters are plain query params: `?status=paid&from=2026-12-01`.

## Auth

- Signed-in requests send `Authorization: Bearer <Supabase access token>`.
- Guests send no token. The guest cart is identified by the `cart_token` httpOnly cookie (`SameSite=Lax`, `Secure`).
- `/admin/*` requires an admin profile.

## Idempotency

- `POST /checkout` accepts an `Idempotency-Key` header (UUID). Retrying with the same key returns the same order and payment link.
- Webhooks (`POST /webhooks/xendit`) are verified first (`x-callback-token`), then de-duplicated by the provider's event id in `webhook_events`: a repeat answers 200 with `duplicate: true` and changes nothing.

## Revalidation

The store caches API responses under Next.js cache tags. After a change, the API calls the store's
`POST /api/revalidate` with `Authorization: Bearer <REVALIDATE_SECRET>` and the body
`{ "tags": [ … ] }`. It doesn't wait for that call before answering, and doesn't retry it: a
failure is logged, and the change is saved either way.

| After a change to | Tags |
| --- | --- |
| A product: details, options, variants, images, price, stock, new license keys, archiving | `products`, `product:<id>` |
| Categories: create, edit, delete, reorder | `categories`, `products` |
| Page content | `content:<key>`, e.g. `content:landing` |
| Store settings: profile, social links, email sender | `store` |

Product pages are fetched by slug, so tag them `products` like the lists. Changes the store never
shows send nothing: a product's digital files, and a duplicate, which starts as a draft.

## Versioning

- Additive changes (new endpoint, new optional field) stay in `/api/v1`.
- Removing or renaming a field, changing a type or changing behaviour needs `/api/v2` for that endpoint, and v1 keeps working until the client has moved.

# Architecture decision records

Each record explains one significant decision: the situation, what was chosen, and what follows from it. Records are never rewritten; a changed decision gets a new record that supersedes the old one.

| # | Decision | Status |
| --- | --- | --- |
| [0001](0001-separate-client-and-server-repos.md) | Separate client and server repositories | Accepted |
| [0002](0002-express-and-prisma.md) | Express and Prisma for the API | Accepted |
| [0003](0003-supabase-auth-and-postgres.md) | Supabase for Postgres and authentication | Accepted |
| [0004](0004-xendit-over-stripe.md) | Xendit instead of Stripe for payments | Accepted |
| [0005](0005-rajaongkir-city-level-rates.md) | RajaOngkir with city-level shipping rates | Superseded by 0007 |
| [0006](0006-render-and-cloudflare-hosting.md) | Render for the API, Cloudflare for the storefront | Accepted |
| [0007](0007-rajaongkir-destination-search.md) | RajaOngkir rates by searched destination | Accepted |

New record: copy the structure of an existing one (Status, Context, Decision, Consequences), number it next in sequence and add it to this table.

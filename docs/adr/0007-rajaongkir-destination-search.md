# 0007. RajaOngkir rates by searched destination

- **Status:** Accepted
- **Date:** 2026-12-10
- **Supersedes:** [0005](0005-rajaongkir-city-level-rates.md)

## Context

RajaOngkir moved to Komerce's API (`rajaongkir.komerce.id`). The new API has no city-to-city rates: rates are calculated between districts (kecamatan) or between the destinations its search returns (kelurahan, with postal code). Listing every district takes one request per city, about 500, so importing them would use up the free plan's daily quota. 0005 assumed city-level rates from an imported province and city list.

## Decision

The customer searches for their destination, and rates are calculated from the store's origin to that destination, still behind the `ShippingProvider` interface.

- At checkout the customer types a kelurahan, kecamatan or postal code and picks one result, for example `CIPADUNG, CIBIRU, BANDUNG, JAWA BARAT, 40614`, as Indonesian marketplaces do. The API proxies the search and keeps results for a day.
- The chosen destination's RajaOngkir id, with its province, city, district, kelurahan and postal code, is saved on the address and copied into the order's address snapshot.
- Rates come from one request for all enabled couriers, cached for 10 minutes per origin, destination and weight. The chosen rate is stored on the order.
- When RajaOngkir fails or no origin is set, the store falls back to flat rates the admin sets per zone (same city, same province, elsewhere).
- Nothing is imported, so there is no refresh job.

## Consequences

- Rates are more precise than in 0005, and the address form is one search field plus the street line.
- Every search that isn't cached is a request against the daily quota. The search needs at least 3 characters, the client debounces it, and the endpoint is rate-limited with the other public endpoints.
- Destination ids come from RajaOngkir; another provider would need its own ids and a new adapter.

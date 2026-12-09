# 0005. RajaOngkir with city-level shipping rates

- **Status:** Superseded by [0007](0007-rajaongkir-destination-search.md)
- **Date:** 2026-12-04

## Context

Physical orders need shipping costs from Indonesian couriers. RajaOngkir offers rates by city on its Starter plan, and more precise rates on paid plans.

## Decision

Use RajaOngkir Starter with city-level rates, behind a `ShippingProvider` interface.

- The customer picks a province and city; the API asks RajaOngkir for rates from the store's origin city using the cart's total weight.
- Province and city lists are cached, and rates are cached briefly per origin, destination, weight and courier.
- The chosen rate is stored on the order, so later price changes don't affect it.

## Consequences

- Rates are less precise than district-level rates; acceptable for this store.
- Tracking numbers are entered by the admin when an order ships, not fetched from the provider.
- A more precise plan or another provider can replace it through the same interface.

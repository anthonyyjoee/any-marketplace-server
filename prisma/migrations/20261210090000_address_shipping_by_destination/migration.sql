-- Shipping rates are calculated to the destination the customer searched for (a kelurahan, see
-- ADR 0007) instead of a city. The ids saved so far are city ids from the old API and only demo
-- addresses exist; the demo seed writes destination ids.
ALTER TABLE "addresses" RENAME COLUMN "rajaongkir_city_id" TO "rajaongkir_destination_id";

-- Kelurahan or desa; RajaOngkir returns none for some destinations.
ALTER TABLE "addresses" ADD COLUMN "subdistrict" TEXT;

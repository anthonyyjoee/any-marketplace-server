-- An order item gets one license key per unit bought (DIG-3), so it can hold several keys.
DROP INDEX "license_keys_order_item_id_key";

CREATE INDEX "license_keys_order_item_id_idx" ON "license_keys"("order_item_id");

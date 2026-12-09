-- A repeated checkout submit (same Idempotency-Key) finds the order it created.
ALTER TABLE "orders" ADD COLUMN "idempotency_key" TEXT;
CREATE UNIQUE INDEX "orders_idempotency_key_key" ON "orders"("idempotency_key");

-- Payments taken by the fake provider in development and tests.
ALTER TYPE "payment_provider" ADD VALUE 'fake';

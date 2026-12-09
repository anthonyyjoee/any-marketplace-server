-- Stock moves from each variant into a stock pool, which variants of one product can share.

-- CreateTable
CREATE TABLE "stock_pools" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "stock" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_pools_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_pools_product_id_idx" ON "stock_pools"("product_id");

-- AddForeignKey
ALTER TABLE "stock_pools" ADD CONSTRAINT "stock_pools_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "stock_pools" ADD CONSTRAINT "stock_pools_stock_check" CHECK ("stock" >= 0);

-- Every existing variant gets its own pool, with the variant's id and stock.
INSERT INTO "stock_pools" ("id", "product_id", "stock")
SELECT "id", "product_id", "stock" FROM "product_variants";

-- AlterTable
ALTER TABLE "product_variants" ADD COLUMN "stock_pool_id" UUID;
UPDATE "product_variants" SET "stock_pool_id" = "id";
ALTER TABLE "product_variants" ALTER COLUMN "stock_pool_id" SET NOT NULL;
ALTER TABLE "product_variants" DROP CONSTRAINT "product_variants_stock_check";
ALTER TABLE "product_variants" DROP COLUMN "stock";

-- CreateIndex
CREATE INDEX "product_variants_stock_pool_id_idx" ON "product_variants"("stock_pool_id");

-- AddForeignKey
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_stock_pool_id_fkey" FOREIGN KEY ("stock_pool_id") REFERENCES "stock_pools"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- RLS on with no policies (see the profiles migration).
ALTER TABLE "stock_pools" ENABLE ROW LEVEL SECURITY;

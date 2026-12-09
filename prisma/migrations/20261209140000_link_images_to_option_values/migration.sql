-- AlterTable
ALTER TABLE "product_images" ADD COLUMN     "option_key" TEXT,
ADD COLUMN     "option_value" TEXT;

ALTER TABLE "product_images" ADD CONSTRAINT "product_images_option_check"
  CHECK (("option_key" IS NULL) = ("option_value" IS NULL));

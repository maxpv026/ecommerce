-- Per-buyer VAT (lib/vat) + tax-inclusive, deposit-free cylinder prices
-- (Product.taxInclusive / OrderItem.taxInclusive, lib/cart). ADR freight is
-- frozen per order in Order.shippingAmount (0 on a tax-inclusive-only order,
-- whose ADR delivery is arranged and billed separately).
-- Additive and idempotent: new nullable Order columns, two boolean flags
-- defaulting to false — every existing product, order and item reads as
-- before. Apply BEFORE building/deploying the code that selects them (the
-- build prerenders pages that read Product.taxInclusive).
-- Apply: npx prisma db execute --file prisma/sql/2026-12-09_vat_snapshot_tax_inclusive.sql

ALTER TABLE "Product"   ADD COLUMN IF NOT EXISTS "taxInclusive" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "OrderItem" ADD COLUMN IF NOT EXISTS "taxInclusive" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "vatRate" DECIMAL(5,4);
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "vatTreatment" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "shippingAmount" DECIMAL(10,2);
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "buyerCountry" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "buyerVatNumber" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "vatCheck" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "vatCheckedAt" TIMESTAMP(3);

-- "Available on order": out-of-stock products stay orderable (backorders),
-- and products without a price carry an estimated EU B2B market price.
--
-- Additive only, and safe to re-run. Applied with
--   npx prisma db execute --file prisma/sql/2026-11-28_available_on_order.sql
-- (never `db push`: it would drop the hand-made pgvector index).
--
-- Rollback, if ever needed:
--   ALTER TABLE "OrderItem" DROP COLUMN IF EXISTS "backorderQty";
--   ALTER TABLE "Product" DROP COLUMN IF EXISTS "priceEstimated";

ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "priceEstimated" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "OrderItem" ADD COLUMN IF NOT EXISTS "backorderQty" INTEGER NOT NULL DEFAULT 0;

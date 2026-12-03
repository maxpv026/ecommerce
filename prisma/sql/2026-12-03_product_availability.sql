-- Admin product editor: two availability controls the catalog had no column for.
--
--   "quoteOnly"     Request a quote even with stock on hand ("On order" mode in /admin).
--                   false (default) = as before: on the shelf → Add to cart.
--   "leadTimeDays"  Lead time shown while a size is on order ("14+ days"); NULL = the
--                   shop default of 14.
--
-- Additive only, safe to re-run; existing rows keep today's behaviour. Applied with
--   npx prisma db execute --file prisma/sql/2026-12-03_product_availability.sql
--
-- Rollback:
--   ALTER TABLE "Product" DROP COLUMN IF EXISTS "quoteOnly";
--   ALTER TABLE "Product" DROP COLUMN IF EXISTS "leadTimeDays";

ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "quoteOnly" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "leadTimeDays" INTEGER;

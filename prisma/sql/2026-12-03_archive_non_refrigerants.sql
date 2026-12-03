-- The shop lists ONLY the 24 refrigerant pack sizes of 2026-12-03_refrigerant_catalog.sql.
-- This archives every other listed product — the two left after that sync were the
-- 4-valve manifold (HC-MAN-4V) and the recovery cylinder (HC-REC-50) — with the same
-- soft delete the storefront filters on (Product.archivedAt, LISTED). Nothing is deleted:
-- orders, quotes, invoices, favourites and waitlists keep their rows.
--
-- Idempotent: a second run matches nothing. Applied with
--   npx prisma db execute --file prisma/sql/2026-12-03_archive_non_refrigerants.sql
-- (the database is shared with production; the cached catalog catches up within 5 min).
-- From now on, products are archived and restored from /admin/inventory.
--
-- Rollback: UPDATE "Product" SET "archivedAt" = NULL WHERE "sku" IN ('HC-MAN-4V', 'HC-REC-50');

UPDATE "Product" SET "archivedAt" = now(), "updatedAt" = now()
WHERE "archivedAt" IS NULL
  AND "sku" NOT IN ('R134A-2', 'R134A-5', 'R134A-12', 'R134A-40', 'R134A-950', 'R32-0.8', 'R32-1.8', 'R32-5', 'R32-9', 'R410A-0.8', 'R410A-1.8', 'R410A-5', 'R410A', 'R410A-740', 'R404A-1.7', 'R404A-5', 'R404A', 'R404A-30', 'R407C', 'R422D-5', 'R449A', 'R452A', 'R448A', 'R1234YF-5');

-- Refrigerant catalog sync, 2026-12-03: ONLY these gases and pack sizes are offered.
--
--   R-134a   2 · 5 · 12 · 40 · 950 kg        R-404A   1.7 · 5 · 10 · 30 kg
--   R-32     0.8 · 1.8 · 5 · 9 kg            R-407C   10 kg
--   R-410A   0.8 · 1.8 · 5 · 10 · 740 kg     R-422D   5 kg   (the brief's "R-422": the catalog's existing blend)
--   R-448A   10 kg    R-449A   10 kg    R-452A   10 kg    R-1234yf   5 kg
--
-- 1. Adds the 18 missing sizes: unpriced (0 €/kg → "Price on request") and with no stock, so
--    they are "Available on order · 14+ days" and can only be quoted (lib/waitlist isQuoteOnly;
--    checkout refuses them). Ids are deterministic, so a re-run inserts nothing.
-- 2. Re-lists any of the 24 target SKUs that is archived.
-- 3. Archives (Product.archivedAt — the storefront's LISTED filter) every other refrigerant row.
--    Nothing is deleted: order, quote, favourite and waitlist rows keep their foreign keys.
--
-- The six sizes that stay (R134A-12, R410A, R404A, R407C, R449A, R452A) are not written: their
-- id, SKU, URL, price and stock are exactly as before. Equipment and recovery rows are untouched.
--
-- Idempotent. Applied with
--   npx prisma db execute --file prisma/sql/2026-12-03_refrigerant_catalog.sql
-- The database is shared with production, so applying it IS the production change; the
-- cached catalog (5 min) catches up on its own.
--
-- Rollback (re-list what this archived; the new sizes can be archived the same way):
--   UPDATE "Product" SET "archivedAt" = NULL WHERE sku IN ('R134A', 'HC-134A-50', 'HC-134A-25',
--     'HC-R134A-30', 'R32', 'HC-R32-55', 'HC-R32-50', 'HC-R32-25', 'HC-404A-24', 'HC-404A-50',
--     'HC-407C-100', 'HC-407C-25', 'HC-410A-100', 'HC-R410A-25', 'HC-410A-50', 'R422D', 'R125A',
--     'R407F', 'R507', 'R513A', 'HC-BLEND-C1');

BEGIN;

INSERT INTO "Product" ("id", "name", "sku", "weight", "gwpClass", "inStock", "pricePerKg", "weightKg", "priceEstimated", "stockQuantity", "cylinderDeposit", "purity", "gwp", "stock", "category", "containerType", "createdAt", "updatedAt")
VALUES
  ('c' || substr(md5('catalog-2026-12-03:R134A-2'), 1, 24), 'R-134a', 'R134A-2', '2 kg cylinder', 'A1', false, 0, 2, false, 0, 15.00, 99.90, 1430, 'out', 'cylinders', 'Cylinder', now(), now()),
  ('c' || substr(md5('catalog-2026-12-03:R134A-5'), 1, 24), 'R-134a', 'R134A-5', '5 kg cylinder', 'A1', false, 0, 5, false, 0, 15.00, 99.90, 1430, 'out', 'cylinders', 'Cylinder', now(), now()),
  ('c' || substr(md5('catalog-2026-12-03:R134A-40'), 1, 24), 'R-134a', 'R134A-40', '40 kg cylinder', 'A1', false, 0, 40, false, 0, 15.00, 99.90, 1430, 'out', 'cylinders', 'Cylinder', now(), now()),
  ('c' || substr(md5('catalog-2026-12-03:R134A-950'), 1, 24), 'R-134a', 'R134A-950', '950 kg drum', 'A1', false, 0, 950, false, 0, 0.00, 99.90, 1430, 'out', 'cylinders', 'Drum', now(), now()),
  ('c' || substr(md5('catalog-2026-12-03:R32-0.8'), 1, 24), 'R-32', 'R32-0.8', '0.8 kg can', 'A2L', false, 0, 0.8, false, 0, 0.00, 99.90, 675, 'out', 'cylinders', 'Can', now(), now()),
  ('c' || substr(md5('catalog-2026-12-03:R32-1.8'), 1, 24), 'R-32', 'R32-1.8', '1.8 kg cylinder', 'A2L', false, 0, 1.8, false, 0, 15.00, 99.90, 675, 'out', 'cylinders', 'Cylinder', now(), now()),
  ('c' || substr(md5('catalog-2026-12-03:R32-5'), 1, 24), 'R-32', 'R32-5', '5 kg cylinder', 'A2L', false, 0, 5, false, 0, 15.00, 99.90, 675, 'out', 'cylinders', 'Cylinder', now(), now()),
  ('c' || substr(md5('catalog-2026-12-03:R32-9'), 1, 24), 'R-32', 'R32-9', '9 kg cylinder', 'A2L', false, 0, 9, false, 0, 15.00, 99.90, 675, 'out', 'cylinders', 'Cylinder', now(), now()),
  ('c' || substr(md5('catalog-2026-12-03:R410A-0.8'), 1, 24), 'R-410A', 'R410A-0.8', '0.8 kg can', 'A1', false, 0, 0.8, false, 0, 0.00, 99.90, 2088, 'out', 'cylinders', 'Can', now(), now()),
  ('c' || substr(md5('catalog-2026-12-03:R410A-1.8'), 1, 24), 'R-410A', 'R410A-1.8', '1.8 kg cylinder', 'A1', false, 0, 1.8, false, 0, 15.00, 99.90, 2088, 'out', 'cylinders', 'Cylinder', now(), now()),
  ('c' || substr(md5('catalog-2026-12-03:R410A-5'), 1, 24), 'R-410A', 'R410A-5', '5 kg cylinder', 'A1', false, 0, 5, false, 0, 15.00, 99.90, 2088, 'out', 'cylinders', 'Cylinder', now(), now()),
  ('c' || substr(md5('catalog-2026-12-03:R410A-740'), 1, 24), 'R-410A', 'R410A-740', '740 kg drum', 'A1', false, 0, 740, false, 0, 0.00, 99.90, 2088, 'out', 'cylinders', 'Drum', now(), now()),
  ('c' || substr(md5('catalog-2026-12-03:R404A-1.7'), 1, 24), 'R-404A', 'R404A-1.7', '1.7 kg cylinder', 'A1', false, 0, 1.7, false, 0, 15.00, 99.90, 3922, 'out', 'cylinders', 'Cylinder', now(), now()),
  ('c' || substr(md5('catalog-2026-12-03:R404A-5'), 1, 24), 'R-404A', 'R404A-5', '5 kg cylinder', 'A1', false, 0, 5, false, 0, 15.00, 99.90, 3922, 'out', 'cylinders', 'Cylinder', now(), now()),
  ('c' || substr(md5('catalog-2026-12-03:R404A-30'), 1, 24), 'R-404A', 'R404A-30', '30 kg cylinder', 'A1', false, 0, 30, false, 0, 15.00, 99.90, 3922, 'out', 'cylinders', 'Cylinder', now(), now()),
  ('c' || substr(md5('catalog-2026-12-03:R422D-5'), 1, 24), 'R-422D', 'R422D-5', '5 kg cylinder', 'A1', false, 0, 5, false, 0, 15.00, 99.90, 2729, 'out', 'cylinders', 'Cylinder', now(), now()),
  ('c' || substr(md5('catalog-2026-12-03:R448A'), 1, 24), 'R-448A', 'R448A', '10 kg cylinder', 'A1', false, 0, 10, false, 0, 15.00, NULL, 1387, 'out', 'cylinders', 'Cylinder', now(), now()),
  ('c' || substr(md5('catalog-2026-12-03:R1234YF-5'), 1, 24), 'R-1234yf', 'R1234YF-5', '5 kg cylinder', 'A2L', false, 0, 5, false, 0, 15.00, NULL, 4, 'out', 'cylinders', 'Cylinder', now(), now())
ON CONFLICT ("sku") DO NOTHING;

UPDATE "Product" SET "archivedAt" = NULL, "updatedAt" = now()
WHERE "sku" IN ('R134A-2', 'R134A-5', 'R134A-12', 'R134A-40', 'R134A-950', 'R32-0.8', 'R32-1.8', 'R32-5', 'R32-9', 'R410A-0.8', 'R410A-1.8', 'R410A-5', 'R410A', 'R410A-740', 'R404A-1.7', 'R404A-5', 'R404A', 'R404A-30', 'R407C', 'R422D-5', 'R449A', 'R452A', 'R448A', 'R1234YF-5') AND "archivedAt" IS NOT NULL;

UPDATE "Product" SET "archivedAt" = now(), "updatedAt" = now()
WHERE "category" IN ('cylinders', 'blends') AND "archivedAt" IS NULL
  AND "sku" NOT IN ('R134A-2', 'R134A-5', 'R134A-12', 'R134A-40', 'R134A-950', 'R32-0.8', 'R32-1.8', 'R32-5', 'R32-9', 'R410A-0.8', 'R410A-1.8', 'R410A-5', 'R410A', 'R410A-740', 'R404A-1.7', 'R404A-5', 'R404A', 'R404A-30', 'R407C', 'R422D-5', 'R449A', 'R452A', 'R448A', 'R1234YF-5');

COMMIT;

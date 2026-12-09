-- R-134a 12 kg (SKU R134A-12): 329,00 € per cylinder, TAX-INCLUSIVE — the
-- final handover price of the cylinder (VAT inside when it applies, never
-- added on top) with no separate cylinder deposit. ADR delivery is NOT
-- included and NOT free: it is arranged and billed separately after order
-- confirmation, never added to this 329,00 € order total or its invoice.
-- 329 / 12 = 27.41666… €/kg, so pricePerKg × 12 kg rounds to exactly 329.00
-- (shown as 27,42 €/kg). Only price + flag change: SKU, id (the product URL),
-- stock, cylinderDeposit and every other column stay as they are.
-- Apply AFTER the new code is live (the old code ignores taxInclusive and
-- would add the deposit and 20% VAT on top of 329,00), then expire the
-- catalogue cache (/admin save, or the CRM webhook) so the storefront re-reads it.
-- Apply: npx prisma db execute --file prisma/sql/2026-12-09_r134a12_tax_inclusive_329.sql

UPDATE "Product"
SET "pricePerKg" = 329.0 / 12, "taxInclusive" = true, "updatedAt" = NOW()
WHERE "sku" = 'R134A-12';

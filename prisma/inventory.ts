import type { PrismaClient } from "../lib/generated/prisma/client";
import { stockStateForQuantity } from "../lib/inventory";
import { CYLINDER_DEPOSIT_EUR } from "../lib/pricing";
import { sizeLabel } from "../lib/productFamily";

// The refrigerant inventory as the CRM knows it — the single source of
// truth for which cylinders the shop sells, at what per-kg rate, in what
// pack size, and whether they are on hand. Re-running the seed re-applies
// these rules (prices included); day-to-day changes come from the CRM
// webhook.
//
// PRICING IS PER KILOGRAM. A cylinder's gas price is pricePerKg × weightKg
// (10 kg baseline → R32 = €250.00). The mandatory €15 cylinder deposit is
// a separate column (cylinderDeposit) and a separate cart line — never
// folded into the gas price and independent of the cylinder's weight.

export interface InventoryItem {
  sku: string;
  name: string;
  /** Gas price per kilogram, EUR. 0 = not priced yet: listed, quote-only ("Price on request"). */
  pricePerKg: number;
  /** pricePerKg is an estimated EU B2B market price, not our own (Product.priceEstimated). */
  priceEstimated?: boolean;
  /** Net gas weight of one container, kg. */
  weightKg: number;
  /** lib/productFamily CONTAINER_TYPES. */
  containerType: "Cylinder" | "Drum" | "Can";
  /** Initial on-hand count; 0 keeps the product listed but quote-only. */
  stockQuantity: number;
  gwpClass: "A1" | "A2L";
  gwp: number;
  /** Batch purity, %; null where no figure has been given for that gas. */
  purity: number | null;
}

/** Baseline pack size for every CRM-listed refrigerant. */
export const BASELINE_CYLINDER_KG = 10;

// The refrigerant catalog as of 2026-12-03 — ONLY these gases and pack
// sizes are offered (lib/gasMarks GAS_MARKS). The production rows were synced
// by prisma/sql/2026-12-03_refrigerant_catalog.sql, which leaves the live
// price and stock of existing rows alone; this list is for seeding a fresh
// database. R-134a 12 kg (R134A-12) is the only size on the shelf
// (€28.00/kg = €336.00 per cylinder, ex. VAT); every other size is "Available
// on order · 14+ days" and quote-only. The new pack sizes have no price yet
// (0 → "Price on request") until the CRM or the admin editor sets one.
// R-422 is listed as R-422D, the blend the catalog already carried.
const A1 = { gwpClass: "A1" as const };
const R134A = { name: "R-134a", ...A1, gwp: 1430, purity: 99.9 };
const R32 = { name: "R-32", gwpClass: "A2L" as const, gwp: 675, purity: 99.9 };
const R410A = { name: "R-410A", ...A1, gwp: 2088, purity: 99.9 };
const R404A = { name: "R-404A", ...A1, gwp: 3922, purity: 99.9 };
const quote = { pricePerKg: 0, stockQuantity: 0 };
export const INVENTORY: InventoryItem[] = [
  // ── R-134a ──
  { sku: "R134A-2", ...R134A, ...quote, weightKg: 2, containerType: "Cylinder" },
  { sku: "R134A-5", ...R134A, ...quote, weightKg: 5, containerType: "Cylinder" },
  { sku: "R134A-12", ...R134A, pricePerKg: 28.0, weightKg: 12, stockQuantity: 120, containerType: "Cylinder" },
  { sku: "R134A-40", ...R134A, ...quote, weightKg: 40, containerType: "Cylinder" },
  { sku: "R134A-950", ...R134A, ...quote, weightKg: 950, containerType: "Drum" },
  // ── R-32 ──
  { sku: "R32-0.8", ...R32, ...quote, weightKg: 0.8, containerType: "Can" },
  { sku: "R32-1.8", ...R32, ...quote, weightKg: 1.8, containerType: "Cylinder" },
  { sku: "R32-5", ...R32, ...quote, weightKg: 5, containerType: "Cylinder" },
  { sku: "R32-9", ...R32, ...quote, weightKg: 9, containerType: "Cylinder" },
  // ── R-410A ──
  { sku: "R410A-0.8", ...R410A, ...quote, weightKg: 0.8, containerType: "Can" },
  { sku: "R410A-1.8", ...R410A, ...quote, weightKg: 1.8, containerType: "Cylinder" },
  { sku: "R410A-5", ...R410A, ...quote, weightKg: 5, containerType: "Cylinder" },
  { sku: "R410A", ...R410A, pricePerKg: 34.0, weightKg: BASELINE_CYLINDER_KG, stockQuantity: 0, containerType: "Cylinder" },
  { sku: "R410A-740", ...R410A, ...quote, weightKg: 740, containerType: "Drum" },
  // ── R-404A ── (10 kg: estimated EU B2B market price, 2026-11-28)
  { sku: "R404A-1.7", ...R404A, ...quote, weightKg: 1.7, containerType: "Cylinder" },
  { sku: "R404A-5", ...R404A, ...quote, weightKg: 5, containerType: "Cylinder" },
  { sku: "R404A", ...R404A, pricePerKg: 52.0, priceEstimated: true, weightKg: BASELINE_CYLINDER_KG, stockQuantity: 0, containerType: "Cylinder" },
  { sku: "R404A-30", ...R404A, ...quote, weightKg: 30, containerType: "Cylinder" },
  // ── Single sizes ── (estimated prices: median ex-VAT EU shop list prices, Nov 2026)
  { sku: "R407C", name: "R-407C", ...A1, gwp: 1774, purity: 99.9, pricePerKg: 39.0, priceEstimated: true, weightKg: BASELINE_CYLINDER_KG, stockQuantity: 0, containerType: "Cylinder" },
  { sku: "R422D-5", name: "R-422D", ...A1, gwp: 2729, purity: 99.9, ...quote, weightKg: 5, containerType: "Cylinder" },
  { sku: "R449A", name: "R-449A", ...A1, gwp: 1397, purity: 99.9, pricePerKg: 52.0, priceEstimated: true, weightKg: BASELINE_CYLINDER_KG, stockQuantity: 0, containerType: "Cylinder" },
  { sku: "R452A", name: "R-452A", ...A1, gwp: 2140, purity: 99.9, pricePerKg: 75.0, priceEstimated: true, weightKg: BASELINE_CYLINDER_KG, stockQuantity: 0, containerType: "Cylinder" },
  { sku: "R448A", name: "R-448A", ...A1, gwp: 1387, purity: null, ...quote, weightKg: BASELINE_CYLINDER_KG, containerType: "Cylinder" },
  { sku: "R1234YF-5", name: "R-1234yf", gwpClass: "A2L", gwp: 4, purity: null, ...quote, weightKg: 5, containerType: "Cylinder" },
];

/** Refillable cylinders carry the standard deposit; cans and ton drums are settled with the quote. */
export const depositFor = (containerType: InventoryItem["containerType"]) => (containerType === "Cylinder" ? CYLINDER_DEPOSIT_EUR : 0);

/**
 * Upserts every listed refrigerant and archives any other refrigerant row
 * (Product.archivedAt — the storefront's LISTED filter hides it) so the shop
 * can only offer the catalog above. Archived rows are kept — order and quote
 * history references them — with zero stock. Equipment is left untouched.
 *
 * DEV / FRESH DATABASES ONLY: the upsert re-applies these prices and initial
 * stock, so running it against the shared production database would
 * overwrite live figures (R134A-12's stock among them). Production catalog
 * changes go through guarded SQL in prisma/sql/.
 */
export async function seedInventory(prisma: PrismaClient): Promise<{ upserted: number; retired: number }> {
  for (const item of INVENTORY) {
    const stock = stockStateForQuantity(item.stockQuantity);
    const data = {
      name: item.name,
      pricePerKg: item.pricePerKg,
      priceEstimated: item.priceEstimated ?? false,
      weightKg: item.weightKg,
      weight: sizeLabel(item.weightKg, item.containerType),
      containerType: item.containerType,
      cylinderDeposit: depositFor(item.containerType),
      archivedAt: null,
      gwpClass: item.gwpClass,
      gwp: item.gwp,
      purity: item.purity,
      category: "cylinders",
      ...stock,
    };
    await prisma.product.upsert({
      where: { sku: item.sku },
      // Re-applies the pricing rules and the initial availability on every
      // run; the CRM webhook is what moves quantities and prices after that.
      update: data,
      create: { sku: item.sku, ...data },
    });
  }

  const listed = INVENTORY.map((i) => i.sku);
  const retired = await prisma.product.updateMany({
    where: { sku: { notIn: listed }, category: { in: ["cylinders", "blends"] }, archivedAt: null },
    data: { inStock: false, stockQuantity: 0, stock: "out", archivedAt: new Date() },
  });

  return { upserted: INVENTORY.length, retired: retired.count };
}

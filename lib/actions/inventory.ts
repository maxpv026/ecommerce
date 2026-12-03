"use server";

import { z } from "zod";
import { revalidatePath, revalidateTag } from "next/cache";
import { expireCatalog } from "@/lib/catalogCache";
import { auth } from "@/auth";
import prisma from "@/lib/prisma";
import { requirePermission } from "@/lib/admin/permissions";
import { stockStateForQuantity } from "@/lib/inventory";
import { CATALOG_COUNTS_TAG } from "@/lib/cacheTags";
import { CONTAINER_TYPES, LISTED, normalizeFamilyKey, sizeLabel } from "@/lib/productFamily";
import { updateInventory } from "@/lib/actions/adminInventory";
import { isPricedPerKg } from "@/lib/pricing";
import { PRODUCT_CATEGORIES, SAFETY_CLASSES } from "@/lib/productEditor";
import { after } from "next/server";
import { isPriceDrop, notifyPriceDrop, type PriceSnapshot } from "@/lib/priceDrop";
import { onPriceChange } from "@/lib/priceHistory";

/**
 * Product sizes ("variants") for the admin inventory screen.
 *
 * A size is a Product row of its own — own SKU, price, weight, deposit,
 * stock, CRM id and order history — and `familyKey` groups the rows that are
 * sizes of one product (lib/productFamily). So adding a size creates a row,
 * and editing one updates that row; nothing here ever rewrites an order,
 * since OrderItem keeps its own price/weight snapshot.
 *
 * Stock is the one field not written here: a quantity change goes through
 * updateInventory, the path shared with the CRM webhook, so a size taken
 * from 0 to a positive number still emails its waitlist.
 */

type Failure = { ok: false; error: string; field?: string };

export type VariantResult =
  | { ok: true; id: string; sku: string; created: boolean; stockMessage: string | null }
  | Failure;

/**
 * Catalog structure — create, rename, reprice, regroup, archive — is the
 * owner's (inventory.catalog). Stock counts, deposits and the availability
 * mode on an existing row are operations (inventory.stock): see upsertVariant.
 */
async function admin(permission: "inventory.catalog" | "inventory.stock" = "inventory.catalog"): Promise<Failure | null> {
  const session = await auth();
  const check = await requirePermission(session?.user?.id, permission);
  return check.ok ? null : { ok: false, error: check.code === "FORBIDDEN" ? "FORBIDDEN" : "Admins only." };
}

const Sku = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .refine((v) => /^[A-Z0-9][A-Z0-9._-]{1,47}$/.test(v), "SKU: 2-48 letters, digits, dots, dashes or underscores.");


const VariantInput = z.object({
  /** The row to edit. Absent → a new product. */
  id: z.string().trim().min(1).max(64).optional(),
  /** New size only (legacy "Add size"): an existing row whose family it joins and whose gas data it copies. */
  familyOf: z.string().trim().min(1).max(64).optional(),
  name: z.string().trim().min(2, "Name is required.").max(120),
  sku: Sku,
  containerType: z.enum(CONTAINER_TYPES),
  weightKg: z.number().gt(0, "Net weight must be above 0 kg.").max(30_000, "Net weight is in kg — 30 000 max."),
  /** 0 = "Price on request" (never sold through the cart). */
  pricePerKg: z.number().min(0, "Price can't be negative.").max(100_000),
  cylinderDeposit: z.number().min(0, "Deposit can't be negative.").max(10_000),
  stockQuantity: z.number().int("Stock is a whole number.").min(0, "Stock can't be negative.").max(1_000_000),
  // ── Full editor (optional: the quick row edit leaves them as stored) ──
  category: z.enum(PRODUCT_CATEGORIES).optional(),
  gwpClass: z.enum(SAFETY_CLASSES).optional(),
  gwp: z.number().int("GWP is a whole number.").min(0, "GWP can't be negative.").max(30_000).nullable().optional(),
  purity: z.number().min(0, "Purity is a percentage.").max(100, "Purity is a percentage — 100 max.").nullable().optional(),
  priceEstimated: z.boolean().optional(),
  quoteOnly: z.boolean().optional(),
  leadTimeDays: z.number().int("Lead time is whole days.").min(1, "Lead time: at least 1 day.").max(365, "Lead time: 365 days max.").nullable().optional(),
});

export type VariantInputData = z.input<typeof VariantInput>;

function refresh() {
  revalidatePath("/[locale]/admin/inventory", "page");
  // Every storefront page that lists or links products, in every locale.
  for (const page of ["/[locale]", "/[locale]/products", "/[locale]/products/[id]", "/[locale]/categories", "/[locale]/search", "/[locale]/compliance/sds"]) {
    revalidatePath(page, "page");
  }
  revalidateTag(CATALOG_COUNTS_TAG, "max");
  // Sizes, prices, families, archive state: the storefront catalog changes now.
  expireCatalog();
}

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === "P2002";

const near = (a: number | null | undefined, b: number | null | undefined) => (a ?? null) === (b ?? null) || (a != null && b != null && Math.abs(a - b) < 1e-9);

/**
 * Creates or saves one product — the quick row edit and the full editor both
 * come through here. Every figure is validated (zod); the SKU must be unique;
 * stock is handed to updateInventory afterwards, the path shared with the CRM
 * webhook, so a size taken from 0 to a positive number still emails its
 * waitlist. Nothing is ever deleted here (archive is archiveProduct).
 */
export async function upsertVariant(raw: VariantInputData): Promise<VariantResult> {
  // The owner may change anything. Operations (ADMIN) may save an EXISTING
  // product whose catalog fields arrive exactly as stored: only stock, the
  // deposit and the availability mode (quoteOnly, lead time) can differ.
  // Checked here against the row, so a hand-built request can't slip a price in.
  const session = await auth();
  const owner = await requirePermission(session?.user?.id, "inventory.catalog");
  const parsedFirst = VariantInput.safeParse(raw);
  if (!owner.ok) {
    if (owner.code !== "FORBIDDEN") return { ok: false, error: "Admins only." };
    const ops = await requirePermission(session?.user?.id, "inventory.stock");
    if (!ops.ok) return { ok: false, error: ops.code === "FORBIDDEN" ? "FORBIDDEN" : "Admins only." };
    if (!parsedFirst.success || !parsedFirst.data.id) return { ok: false, error: "FORBIDDEN" };
    const stored = await prisma.product.findUnique({
      where: { id: parsedFirst.data.id, ...LISTED },
      select: { name: true, sku: true, containerType: true, weightKg: true, pricePerKg: true, category: true, gwpClass: true, gwp: true, purity: true, priceEstimated: true },
    });
    if (!stored) return { ok: false, error: "That product no longer exists — refresh the page." };
    const d = parsedFirst.data;
    const unchanged =
      stored.name === d.name &&
      stored.sku === d.sku &&
      stored.containerType === d.containerType &&
      near(stored.weightKg, d.weightKg) &&
      near(stored.pricePerKg, d.pricePerKg) &&
      (d.category === undefined || d.category === stored.category) &&
      (d.gwpClass === undefined || d.gwpClass === stored.gwpClass) &&
      (d.gwp === undefined || near(d.gwp, stored.gwp)) &&
      (d.purity === undefined || near(d.purity, stored.purity === null ? null : Number(stored.purity))) &&
      (d.priceEstimated === undefined || d.priceEstimated === stored.priceEstimated);
    if (!unchanged) return { ok: false, error: "FORBIDDEN" };
  }

  if (!parsedFirst.success) {
    const issue = parsedFirst.error.issues[0];
    return { ok: false, error: issue?.message ?? "Check the fields.", field: issue ? String(issue.path[0] ?? "") : undefined };
  }
  const input = parsedFirst.data;

  let id: string;
  let created = false;
  // The price before this save, for the price-drop check below.
  let before: PriceSnapshot | null = null;
  try {
    const existing = input.id
      ? await prisma.product.findUnique({
          where: { id: input.id, ...LISTED },
          select: { id: true, category: true, pricePerKg: true, weightKg: true, priceEstimated: true },
        })
      : null;
    if (input.id && !existing) return { ok: false, error: "That product no longer exists — refresh the page." };
    const base = !input.id && input.familyOf
      ? await prisma.product.findUnique({ where: { id: input.familyOf, ...LISTED }, select: { category: true, gwpClass: true, gwp: true, purity: true, familyKey: true } })
      : null;
    if (input.familyOf && !input.id && !base) return { ok: false, error: "That product no longer exists — refresh the page." };

    const category = input.category ?? existing?.category ?? base?.category ?? "cylinders";
    const perKg = isPricedPerKg(category);
    // Per-unit products (equipment, empty recovery cylinders) are priced per
    // piece: weightKg 1 and pricePerKg = the unit price (lib/pricing).
    const weightKg = perKg ? input.weightKg : 1;
    // A price set here is our own: it replaces an estimated market price
    // unless the editor explicitly keeps the flag; "on request" (0) is never estimated.
    const priceChanged = !existing || !near(existing.pricePerKg, input.pricePerKg);
    const priceEstimated = input.pricePerKg > 0 && (input.priceEstimated ?? (priceChanged ? false : existing?.priceEstimated ?? false));

    const fields = {
      name: input.name,
      sku: input.sku,
      containerType: input.containerType,
      weightKg,
      pricePerKg: input.pricePerKg,
      priceEstimated,
      cylinderDeposit: input.cylinderDeposit,
      // The free-text label the cart and emails still read — kept in step
      // with the numbers so "50 lb cylinder" can't survive a change to 800 kg.
      weight: perKg ? sizeLabel(weightKg, input.containerType) : "Unit",
      category,
      ...(input.gwpClass !== undefined ? { gwpClass: input.gwpClass } : {}),
      ...(input.gwp !== undefined ? { gwp: input.gwp } : {}),
      ...(input.purity !== undefined ? { purity: input.purity } : {}),
      ...(input.quoteOnly !== undefined ? { quoteOnly: input.quoteOnly } : {}),
      ...(input.leadTimeDays !== undefined ? { leadTimeDays: input.leadTimeDays } : {}),
    };

    if (existing) {
      await prisma.product.update({ where: { id: existing.id }, data: fields });
      before = { pricePerKg: existing.pricePerKg, weightKg: existing.weightKg };
      id = existing.id;
    } else {
      // A new product starts empty (so quote-only until stock arrives through
      // updateInventory below). Gas facts come from the form, else from the
      // family it was added to.
      const row = await prisma.product.create({
        data: {
          ...fields,
          gwpClass: input.gwpClass ?? base?.gwpClass ?? "n/a",
          gwp: input.gwp !== undefined ? input.gwp : (base?.gwp ?? null),
          purity: input.purity !== undefined ? input.purity : (base?.purity ?? null),
          familyKey: base?.familyKey ?? null,
          ...stockStateForQuantity(0),
        },
        select: { id: true },
      });
      id = row.id;
      created = true;
    }
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: `SKU ${input.sku} is already in use.`, field: "sku" };
    console.error("[inventory] upsertVariant failed:", error);
    return { ok: false, error: "Saving the product failed. See the server log." };
  }

  // Stock last, through the waitlist-aware path. A no-op change is skipped
  // so saving a price doesn't print "stock 40 → 40".
  let stockMessage: string | null = null;
  const current = await prisma.product.findUnique({ where: { id }, select: { stockQuantity: true } });
  if (current && current.stockQuantity !== input.stockQuantity) {
    const report = await updateInventory({ productId: id, newQuantity: input.stockQuantity });
    stockMessage = report.message;
    if (!report.ok) {
      refresh();
      return { ok: false, error: `Saved, but the stock update failed: ${report.message}`, field: "stockQuantity" };
    }
  }

  // Price went down: email the buyers who favourited this size (and opted in
  // to price-drop alerts). Runs after the response is sent — the admin's
  // save doesn't wait on SMTP — and after() keeps the serverless invocation
  // alive until it finishes. The stock update above runs first, so a size
  // restocked and discounted in one save is emailed as purchasable.
  const nextPrice = { pricePerKg: input.pricePerKg, weightKg: input.weightKg };
  if (before && isPriceDrop(before, nextPrice)) {
    const productId = id;
    const previous = before;
    after(() =>
      notifyPriceDrop(productId, previous, nextPrice).catch((error) => console.error(`[price-drop] ${productId} failed:`, error))
    );
  }

  // Any price change (or a new product) goes into the market hub's price record
  // and is checked against buyers' target alerts — after the response.
  if (!before || before.pricePerKg !== input.pricePerKg) {
    const productId = id;
    after(() => onPriceChange([productId]));
  }

  refresh();
  return { ok: true, id, sku: input.sku, created, stockMessage };
}

const FamilyInput = z.object({
  productId: z.string().trim().min(1).max(64),
  /** Empty → back to the default grouping by refrigerant mark. */
  familyKey: z.string().max(80),
});

/**
 * Moves one row into a family (or back to the default grouping). Families
 * are just shared keys, so this is how two existing rows become sizes of
 * one product, or how reclaimed R-404A is split from virgin.
 */
export async function setVariantFamily(raw: z.input<typeof FamilyInput>): Promise<{ ok: true; familyKey: string | null } | Failure> {
  const denied = await admin();
  if (denied) return denied;

  const parsed = FamilyInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Unknown product." };
  const familyKey = normalizeFamilyKey(parsed.data.familyKey) || null;

  const { count } = await prisma.product.updateMany({ where: { id: parsed.data.productId, ...LISTED }, data: { familyKey } });
  if (count === 0) return { ok: false, error: "That product no longer exists — refresh the page." };

  refresh();
  return { ok: true, familyKey };
}

export type ArchiveResult = { ok: true; sku: string; orders: number; quotes: number } | Failure;

const ProductId = z.string().trim().min(1).max(64);

/**
 * Removes a product from the shop — always a soft delete (Product.archivedAt),
 * never a DELETE, whatever its history:
 *
 * - Every catalog read filters on LISTED, so it disappears from the catalogue,
 *   search, categories, quotes and the AI tools, its page returns 404, and
 *   checkout refuses it (PRODUCT_NOT_FOUND; the cart flags the line first).
 * - OrderItem, QuoteItem, invoices, the F-Gas logbook, favourites and the
 *   back-in-stock waitlist keep pointing at the same row, so history is
 *   intact and a restore is a true undo — stock, price and waitlist as they
 *   were. (No restock email goes out while it is archived: lib/inventory.)
 */
export async function archiveProduct(productId: string): Promise<ArchiveResult> {
  const denied = await admin();
  if (denied) return denied;
  const parsed = ProductId.safeParse(productId);
  if (!parsed.success) return { ok: false, error: "Unknown product." };
  const id = parsed.data;

  try {
    const product = await prisma.product.findUnique({ where: { id }, select: { sku: true, archivedAt: true } });
    if (!product) return { ok: false, error: "That product no longer exists — refresh the page." };
    const { count } = await prisma.product.updateMany({ where: { id, ...LISTED }, data: { archivedAt: new Date() } });
    if (count === 0) return { ok: false, error: "That product is already archived — refresh the page." };
    const [orders, quotes] = await Promise.all([prisma.orderItem.count({ where: { productId: id } }), prisma.quoteItem.count({ where: { productId: id } })]);
    refresh();
    return { ok: true, sku: product.sku, orders, quotes };
  } catch (error) {
    console.error("[inventory] archiveProduct failed:", error);
    return { ok: false, error: "Archiving failed. See the server log." };
  }
}

/** Puts an archived size back on sale, as it was (stock untouched). */
export async function restoreProductSize(productId: string): Promise<{ ok: true; sku: string } | Failure> {
  const denied = await admin();
  if (denied) return denied;
  const parsed = ProductId.safeParse(productId);
  if (!parsed.success) return { ok: false, error: "Unknown product." };

  const row = await prisma.product.findUnique({ where: { id: parsed.data }, select: { sku: true } });
  const { count } = await prisma.product.updateMany({ where: { id: parsed.data, archivedAt: { not: null } }, data: { archivedAt: null } });
  if (!row || count === 0) return { ok: false, error: "That size isn't archived — refresh the page." };
  refresh();
  return { ok: true, sku: row.sku };
}

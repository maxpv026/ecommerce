import type { Metadata } from "next";
import prisma from "@/lib/prisma";
import { guardAdmin } from "@/lib/admin/guardAdmin";
import { gasMarkForProduct, imagePathForProduct, modelPathForProduct } from "@/lib/productMedia";
import { productDocument } from "@/lib/productDocuments";
import { GAS_SAFETY } from "@/lib/sdsLibrary";
import { normalizeMark } from "@/lib/gasMarks";
import { requiresFgasCertificate } from "@/lib/fgasSubstances";
import { can } from "@/lib/rbac";
import { isPricedPerKg } from "@/lib/pricing";
import AdminInventoryManager, { type AdminProduct } from "@/components/admin/AdminInventoryManager";

export const metadata: Metadata = {
  title: "Inventory — My Energy Admin",
  description: "Every product: price, stock, availability, compliance data and visibility — with back-in-stock notifications.",
  robots: { index: false, follow: false },
};

// Stock and waitlist counts move on every update; never serve them stale.
export const dynamic = "force-dynamic";

interface AdminInventoryPageProps {
  params: Promise<{ locale: string }>;
}

/**
 * /admin/inventory — one row per product (every size is its own Product row),
 * listed and archived alike, with the facts the editor shows read-only next
 * to the editable columns: the gas mark, UN number, SDS file, F-Gas gate and
 * artwork are derived from the gas (lib/sdsLibrary, lib/productDocuments,
 * lib/fgasSubstances, lib/productMedia), not stored per row.
 */
export default async function AdminInventoryPage({ params }: AdminInventoryPageProps) {
  // One shared gate for every admin route — see lib/admin/guardAdmin.
  const admin = await guardAdmin(params, "inventory.view");

  const [all, waiting, orderRefs, quoteRefs] = await Promise.all([
    prisma.product.findMany({ orderBy: [{ name: "asc" }, { weightKg: "asc" }] }),
    // Grouped queries rather than a count per product.
    prisma.stockSubscription.groupBy({ by: ["productId"], where: { notified: false }, _count: { _all: true } }),
    prisma.orderItem.groupBy({ by: ["productId"], _count: { _all: true } }),
    prisma.quoteItem.groupBy({ by: ["productId"], _count: { _all: true } }),
  ]);
  const waitingFor = new Map(waiting.map((r) => [r.productId, r._count._all]));
  const ordersFor = new Map(orderRefs.map((r) => [r.productId, r._count._all]));
  const quotesFor = new Map(quoteRefs.map((r) => [r.productId, r._count._all]));

  const products: AdminProduct[] = all.map((p) => {
    const mark = gasMarkForProduct(p);
    const safety = mark ? (GAS_SAFETY.find((g) => normalizeMark(g.key) === normalizeMark(mark)) ?? null) : null;
    return {
      id: p.id,
      sku: p.sku,
      name: p.name,
      category: p.category,
      perKg: isPricedPerKg(p.category),
      containerType: p.containerType,
      weightKg: p.weightKg,
      pricePerKg: p.pricePerKg,
      priceEstimated: p.priceEstimated,
      cylinderDeposit: Number(p.cylinderDeposit),
      stockQuantity: p.stockQuantity,
      inStock: p.inStock,
      quoteOnly: p.quoteOnly,
      leadTimeDays: p.leadTimeDays,
      gwpClass: p.gwpClass,
      gwp: p.gwp,
      purity: p.purity === null ? null : Number(p.purity),
      familyKey: p.familyKey,
      crmManaged: p.externalId !== null,
      archivedAt: p.archivedAt?.toISOString() ?? null,
      waitlistCount: waitingFor.get(p.id) ?? 0,
      orders: ordersFor.get(p.id) ?? 0,
      quotes: quotesFor.get(p.id) ?? 0,
      mark: safety?.label ?? (mark ? mark.replace(/^R(?=\d)/, "R-") : null),
      un: safety?.un ?? null,
      sds: productDocument("sds", p) !== null,
      fgas: requiresFgasCertificate(p),
      imageSrc: imagePathForProduct(p),
      hasModel: modelPathForProduct(p) !== null,
    };
  });

  return <AdminInventoryManager products={products} canEditCatalog={can(admin.role, "inventory.catalog")} />;
}

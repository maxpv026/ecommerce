"use client";

import Image from "next/image";
import { useEffect, useState, useTransition } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Archive, BellRing, Copy, ExternalLink, Loader2, Minus, Package, Pencil, Plus, RotateCcw, Search, X } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { archiveProduct, restoreProductSize, setVariantFamily, upsertVariant, type VariantInputData } from "@/lib/actions/inventory";
import { CONTAINER_TYPES, isContainerType, type ContainerType } from "@/lib/productFamily";
import { PRODUCT_CATEGORIES, SAFETY_CLASSES } from "@/lib/productEditor";
import { cylinderGasPrice, perKgFromCylinderPrice } from "@/lib/pricing";
import { QUOTE_LEAD_TIME_DAYS } from "@/lib/waitlist";
import Select from "../ui/Select";

/**
 * /admin/inventory — every product in one table, and a full editor.
 *
 *   Table   search · Status (active / archived / all) · Availability (Add to
 *           cart / quote only) · Gas. Quick edits per row — €/kg ↔ net price
 *           (or "Price on request"), stock, and the Cart / Quote mode — are
 *           drafts with Save / Cancel; Archive asks first, Restore doesn't.
 *   Editor  a slide-over with every stored field (general, pricing &
 *           availability, technical, visibility) plus the facts derived from
 *           the gas (UN, SDS, F-Gas gate, artwork) read-only. "Add product"
 *           opens it empty; "Duplicate" opens it with the row's gas data and
 *           no SKU or weight.
 *
 * Every write goes through lib/actions/inventory (zod-validated, permission-
 * checked, stock through the waitlist-aware path, storefront revalidated).
 * Nothing is ever deleted: removal is archiveProduct.
 */

export interface AdminProduct {
  id: string;
  sku: string;
  name: string;
  category: string;
  /** Sold by the kg (cylinders, blends); otherwise per unit. */
  perKg: boolean;
  containerType: string;
  weightKg: number;
  pricePerKg: number;
  priceEstimated: boolean;
  cylinderDeposit: number;
  stockQuantity: number;
  inStock: boolean;
  quoteOnly: boolean;
  leadTimeDays: number | null;
  gwpClass: string;
  gwp: number | null;
  purity: number | null;
  familyKey: string | null;
  crmManaged: boolean;
  archivedAt: string | null;
  waitlistCount: number;
  orders: number;
  quotes: number;
  /** Derived from the gas, read-only. */
  mark: string | null;
  un: string | null;
  sds: boolean;
  fgas: boolean;
  imageSrc: string | null;
  hasModel: boolean;
}

type Status = "active" | "archived" | "all";
type Availability = "all" | "cart" | "quote";

/** Row quick-edit draft: strings as typed. */
interface RowDraft {
  pricePerKg: string;
  total: string;
  stock: string;
  quoteOnly: boolean;
}

/** Full editor form. */
interface Form {
  name: string;
  sku: string;
  category: string;
  containerType: ContainerType;
  weightKg: string;
  pricePerKg: string;
  total: string;
  onRequest: boolean;
  priceEstimated: boolean;
  cylinderDeposit: string;
  stockQuantity: string;
  quoteOnly: boolean;
  leadTimeDays: string;
  gwpClass: string;
  gwp: string;
  purity: string;
  familyKey: string;
}

type EditorState = { mode: "edit"; product: AdminProduct } | { mode: "create"; from: AdminProduct | null };

const CARD = "rounded-[18px] border border-slate-900/[.07] bg-white/75 dark:border-white/[.08] dark:bg-white/[.04]";
const INPUT =
  "h-9 w-full min-w-0 rounded-[10px] border border-slate-900/[.14] bg-white/90 px-2.5 text-[13px] tabular-nums outline-none focus:border-blue-600 focus:ring-[3px] focus:ring-blue-600/20 disabled:cursor-not-allowed disabled:opacity-55 dark:border-white/[.14] dark:bg-white/[.06]";
const LABEL = "mb-1 block text-[10.5px] font-semibold tracking-[.06em] text-slate-500 uppercase dark:text-slate-400";
const PILL = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11.5px] font-semibold tabular-nums";
const SEG = "flex max-w-full overflow-x-auto rounded-[12px] border border-slate-900/[.1] bg-white/70 p-0.5 [scrollbar-width:none] dark:border-white/[.12] dark:bg-white/[.04]";
const ROW_GRID = "md:grid md:grid-cols-[minmax(0,1.5fr)_minmax(0,1.45fr)_minmax(0,.85fr)_minmax(0,1fr)_minmax(0,auto)] md:items-center md:gap-4";
const ICON_BTN = "inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] border border-slate-900/[.12] px-2.5 text-[12px] font-semibold text-slate-700 transition-colors hover:bg-slate-900/[.05] disabled:opacity-40 dark:border-white/[.14] dark:text-slate-200 dark:hover:bg-white/[.07]";

/** Numbers as typed: comma or dot decimals; blank → NaN. */
const num = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(",", ".")));
const money = (n: number) => (Number.isFinite(n) ? n.toFixed(2) : "");
const keep = (n: number) => String(Number(n.toFixed(4)));

const rowDraftOf = (p: AdminProduct): RowDraft => ({
  pricePerKg: keep(p.pricePerKg),
  total: money(cylinderGasPrice(p.pricePerKg, p.weightKg)),
  stock: String(p.stockQuantity),
  quoteOnly: p.quoteOnly,
});

const formOf = (p: AdminProduct): Form => ({
  name: p.name,
  sku: p.sku,
  category: p.category,
  containerType: isContainerType(p.containerType) ? p.containerType : "Cylinder",
  weightKg: keep(p.weightKg),
  pricePerKg: keep(p.pricePerKg),
  total: money(cylinderGasPrice(p.pricePerKg, p.weightKg)),
  onRequest: !(p.pricePerKg > 0),
  priceEstimated: p.priceEstimated,
  cylinderDeposit: keep(p.cylinderDeposit),
  stockQuantity: String(p.stockQuantity),
  quoteOnly: p.quoteOnly,
  leadTimeDays: p.leadTimeDays === null ? "" : String(p.leadTimeDays),
  gwpClass: p.gwpClass,
  gwp: p.gwp === null ? "" : String(p.gwp),
  purity: p.purity === null ? "" : keep(p.purity),
  familyKey: p.familyKey ?? "",
});

/** Duplicate: the gas's data, no SKU and no weight. */
const duplicateOf = (p: AdminProduct): Form => ({ ...formOf(p), sku: "", weightKg: "", total: "", stockQuantity: "0" });

const blankForm = (): Form => ({
  name: "",
  sku: "",
  category: "cylinders",
  containerType: "Cylinder",
  weightKg: "",
  pricePerKg: "",
  total: "",
  onRequest: true,
  priceEstimated: false,
  cylinderDeposit: "15",
  stockQuantity: "0",
  quoteOnly: false,
  leadTimeDays: "",
  gwpClass: "A1",
  gwp: "",
  purity: "",
  familyKey: "",
});

/** Can a buyer add it to the cart right now (saved figures)? Mirrors lib/waitlist isPurchasable + a price. */
const sellsFromCart = (stock: number, pricePerKg: number, quoteOnly: boolean) => stock > 0 && pricePerKg > 0 && !quoteOnly;

export default function AdminInventoryManager({ products, canEditCatalog = true }: { products: AdminProduct[]; canEditCatalog?: boolean }) {
  const t = useTranslations("AdminInventory");
  const tPack = useTranslations("Pack");
  const locale = useLocale();
  const format = useFormatter();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<Status>("active");
  const [availability, setAvailability] = useState<Availability>("all");
  const [gas, setGas] = useState<string>("all");
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [confirmArchive, setConfirmArchive] = useState<AdminProduct | null>(null);

  const eur = (n: number) => format.number(n, { style: "currency", currency: "EUR" });
  const kg = (n: number) => format.number(n, { maximumFractionDigits: 2 });
  const packLabel = (p: Pick<AdminProduct, "perKg" | "weightKg" | "containerType">) =>
    p.perKg ? `${kg(p.weightKg)} kg · ${tPack(`container_${isContainerType(p.containerType) ? p.containerType : "Cylinder"}`)}` : tPack("unit");
  const leadOf = (p: Pick<AdminProduct, "leadTimeDays">) => p.leadTimeDays ?? QUOTE_LEAD_TIME_DAYS;
  const other = t("otherGroup");
  const groupOf = (p: AdminProduct) => p.mark ?? other;

  // ── Writes ──────────────────────────────────────────────────────────────
  const run = (key: string, task: () => Promise<boolean>) => {
    setBusy(key);
    startTransition(async () => {
      try {
        if (await task()) router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : String(error));
      } finally {
        setBusy(null);
      }
    });
  };

  /** The stored row as an upsert payload (the quick edit overrides a few fields). */
  const payloadOf = (p: AdminProduct): VariantInputData => ({
    id: p.id,
    name: p.name,
    sku: p.sku,
    containerType: isContainerType(p.containerType) ? p.containerType : "Cylinder",
    weightKg: p.weightKg,
    pricePerKg: p.pricePerKg,
    cylinderDeposit: p.cylinderDeposit,
    stockQuantity: p.stockQuantity,
    quoteOnly: p.quoteOnly,
  });

  // ── Row quick edit ──────────────────────────────────────────────────────
  const draftFor = (p: AdminProduct) => drafts[p.id] ?? rowDraftOf(p);
  const setDraft = (p: AdminProduct, next: RowDraft) => setDrafts((all) => ({ ...all, [p.id]: next }));
  const clearDraft = (id: string) =>
    setDrafts((all) => {
      const next = { ...all };
      delete next[id];
      return next;
    });
  const isDirty = (p: AdminProduct) => {
    const d = drafts[p.id];
    if (!d) return false;
    const base = rowDraftOf(p);
    return num(d.pricePerKg) !== num(base.pricePerKg) || num(d.stock) !== num(base.stock) || d.quoteOnly !== base.quoteOnly;
  };
  const editPrice = (p: AdminProduct, d: RowDraft, key: "pricePerKg" | "total", value: string) => {
    const next = { ...d, [key]: value };
    if (key === "total") {
      const total = num(value);
      if (p.weightKg > 0 && total >= 0) next.pricePerKg = String(perKgFromCylinderPrice(total, p.weightKg));
    } else {
      const perKg = num(value);
      next.total = perKg >= 0 ? money(cylinderGasPrice(perKg, p.weightKg)) : "";
    }
    setDraft(p, next);
  };

  const saveRow = (p: AdminProduct) => {
    const d = draftFor(p);
    const pricePerKg = num(d.pricePerKg);
    const stock = num(d.stock);
    if (!(pricePerKg >= 0)) return void toast.error(t("errPrice"));
    if (!Number.isInteger(stock) || stock < 0) return void toast.error(t("errStock"));
    run(`row:${p.id}`, async () => {
      const result = await upsertVariant({ ...payloadOf(p), pricePerKg, stockQuantity: stock, quoteOnly: d.quoteOnly });
      if (!result.ok) {
        toast.error(`${p.sku}: ${result.error}`);
        return false;
      }
      clearDraft(p.id);
      toast.success(result.stockMessage ? `${t("savedSku", { sku: p.sku })} ${result.stockMessage}` : t("savedSku", { sku: p.sku }));
      return true;
    });
  };

  // ── Archive / restore ───────────────────────────────────────────────────
  const archive = (p: AdminProduct) => {
    setConfirmArchive(null);
    run(`archive:${p.id}`, async () => {
      const result = await archiveProduct(p.id);
      if (!result.ok) {
        toast.error(result.error);
        return false;
      }
      toast.success(t("archivedSku", { sku: result.sku }));
      return true;
    });
  };
  const restore = (p: AdminProduct) =>
    run(`restore:${p.id}`, async () => {
      const result = await restoreProductSize(p.id);
      if (!result.ok) {
        toast.error(result.error);
        return false;
      }
      toast.success(t("restoredSku", { sku: result.sku }));
      return true;
    });

  useEffect(() => {
    if (!confirmArchive && !editor) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (confirmArchive) setConfirmArchive(null);
      else setEditor(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmArchive, editor]);

  // ── Filters ─────────────────────────────────────────────────────────────
  const active = products.filter((p) => !p.archivedAt);
  const archived = products.filter((p) => p.archivedAt);
  const cartCount = active.filter((p) => sellsFromCart(p.stockQuantity, p.pricePerKg, p.quoteOnly)).length;
  const marks = [...new Set(products.map(groupOf))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const needle = query.trim().toLowerCase();
  const visible = products.filter((p) => {
    if (status === "active" && p.archivedAt) return false;
    if (status === "archived" && !p.archivedAt) return false;
    const cart = sellsFromCart(p.stockQuantity, p.pricePerKg, p.quoteOnly);
    if (availability === "cart" && !cart) return false;
    if (availability === "quote" && cart) return false;
    if (gas !== "all" && groupOf(p) !== gas) return false;
    if (!needle) return true;
    return [p.name, p.sku, p.mark ?? ""].some((s) => s.toLowerCase().includes(needle));
  });
  // Grouped by gas, in the gas order above; sizes small → large, archived last.
  const groups = marks
    .map((m) => ({ mark: m, rows: visible.filter((p) => groupOf(p) === m).sort((a, b) => Number(Boolean(a.archivedAt)) - Number(Boolean(b.archivedAt)) || a.weightKg - b.weightKg) }))
    .filter((g) => g.rows.length > 0);

  // ── Render helpers ──────────────────────────────────────────────────────
  const salePill = (p: AdminProduct, stock: number, pricePerKg: number, quoteOnly: boolean) => {
    if (p.archivedAt) {
      return (
        <span className="rounded-md bg-slate-900/[.08] px-1.5 py-0.5 text-[10.5px] font-semibold tracking-[.04em] text-slate-600 uppercase dark:bg-white/[.1] dark:text-slate-300" data-archived-badge>
          {t("archivedBadge")}
        </span>
      );
    }
    const cart = sellsFromCart(stock, pricePerKg, quoteOnly);
    return (
      <span
        data-sale-status={p.sku}
        data-sale-mode={cart ? "cart" : "quote"}
        className={`rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold ${cart ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-sky-500/15 text-sky-800 dark:text-sky-300"}`}
      >
        {cart ? t("rowCart") : t("rowQuote", { days: leadOf(p) })}
      </span>
    );
  };

  const modeToggle = (value: boolean, onChange: (quoteOnly: boolean) => void, disabled: boolean, testId: string) => (
    <div role="radiogroup" aria-label={t("modeLabel")} className={`${SEG} w-fit`} data-mode-toggle={testId}>
      {([false, true] as const).map((q) => (
        <button
          key={String(q)}
          type="button"
          role="radio"
          aria-checked={value === q}
          disabled={disabled}
          onClick={() => onChange(q)}
          data-mode={q ? "quote" : "cart"}
          className={`h-8 rounded-[9px] px-2.5 text-[12px] font-semibold whitespace-nowrap transition-colors disabled:opacity-50 ${
            value === q ? (q ? "bg-sky-600 text-white" : "bg-emerald-600 text-white") : "text-slate-600 hover:bg-slate-900/[.05] dark:text-slate-300 dark:hover:bg-white/[.06]"
          }`}
        >
          {q ? t("modeQuote") : t("modeCart")}
        </button>
      ))}
    </div>
  );

  const thumb = (p: AdminProduct) => (
    <span className="flex h-10 w-10 flex-none items-center justify-center overflow-hidden rounded-[11px] border border-slate-900/[.06] bg-slate-100 dark:border-white/[.06] dark:bg-white/[.05]">
      {p.imageSrc ? <Image src={p.imageSrc} alt="" width={40} height={40} sizes="40px" className="h-full w-full object-contain p-1" /> : <Package size={16} strokeWidth={1.8} className="text-slate-400" />}
    </span>
  );

  // ── Render ──────────────────────────────────────────────────────────────
  return (
    <div className="flex-1 bg-slate-50 dark:bg-canvas">
      <div className="mx-auto w-full max-w-[1280px] px-4 py-8 md:px-8 md:py-12" data-inventory-manager>
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="m-0 text-[11px] font-semibold tracking-[.09em] text-slate-400 uppercase dark:text-slate-500">{t("eyebrow")}</p>
            <h1 className="m-0 mt-1.5 text-[26px] font-semibold tracking-[-.04em] md:text-[32px]">{t("title")}</h1>
            <p className="m-0 mt-2 max-w-[760px] text-[13px] leading-[1.6] text-slate-600 dark:text-slate-400">{t("intro")}</p>
            <div className="mt-4 flex flex-wrap gap-2" data-inventory-stats>
              <span className={`${PILL} border-slate-900/[.1] bg-white/70 dark:border-white/10 dark:bg-white/[.05]`}>{t("statActive", { count: active.length })}</span>
              <span className={`${PILL} border-emerald-500/30 bg-emerald-500/[.1] text-emerald-700 dark:text-emerald-400`}>{t("statCart", { count: cartCount })}</span>
              <span className={`${PILL} border-sky-500/30 bg-sky-500/[.1] text-sky-800 dark:text-sky-300`}>{t("statQuote", { count: active.length - cartCount })}</span>
              <span className={`${PILL} border-slate-900/[.1] bg-white/70 text-slate-500 dark:border-white/10 dark:bg-white/[.05] dark:text-slate-400`}>{t("statArchived", { count: archived.length })}</span>
            </div>
          </div>
          {canEditCatalog && (
            <button type="button" onClick={() => setEditor({ mode: "create", from: null })} data-add-product className="inline-flex h-10 items-center gap-1.5 rounded-[12px] bg-blue-700 px-4 text-[13px] font-semibold text-white hover:bg-blue-800">
              <Plus size={15} strokeWidth={2.4} /> {t("addProduct")}
            </button>
          )}
        </header>

        {/* ── Toolbar ── */}
        <div className="sticky top-2 z-20 mb-4 flex flex-col gap-2.5 rounded-[16px] border border-slate-900/[.07] bg-slate-50/90 p-2.5 backdrop-blur-xl lg:flex-row lg:items-center dark:border-white/[.08] dark:bg-canvas/90" data-inventory-toolbar>
          <label className="relative min-w-0 flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("searchPlaceholder")} aria-label={t("searchPlaceholder")} data-inventory-search className={`${INPUT} h-10 pl-9`} />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <div role="radiogroup" aria-label={t("statusLabel")} className={SEG} data-status-tabs>
              {(
                [
                  ["active", t("statusActive"), active.length],
                  ["archived", t("statusArchived"), archived.length],
                  ["all", t("statusAll"), products.length],
                ] as const
              ).map(([value, label, count]) => (
                <button key={value} type="button" role="radio" aria-checked={status === value} onClick={() => setStatus(value)} data-status={value} className={`h-9 rounded-[10px] px-3 text-[12.5px] font-semibold whitespace-nowrap transition-colors ${status === value ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900" : "text-slate-600 hover:bg-slate-900/[.05] dark:text-slate-300 dark:hover:bg-white/[.06]"}`}>
                  {label} <span className="opacity-60 tabular-nums">{count}</span>
                </button>
              ))}
            </div>
            <div role="radiogroup" aria-label={t("availabilityLabel")} className={SEG} data-availability-tabs>
              {(
                [
                  ["all", t("availabilityAll")],
                  ["cart", t("availabilityCart")],
                  ["quote", t("availabilityQuote")],
                ] as const
              ).map(([value, label]) => (
                <button key={value} type="button" role="radio" aria-checked={availability === value} onClick={() => setAvailability(value)} data-availability={value} className={`h-9 rounded-[10px] px-3 text-[12.5px] font-semibold whitespace-nowrap transition-colors ${availability === value ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900" : "text-slate-600 hover:bg-slate-900/[.05] dark:text-slate-300 dark:hover:bg-white/[.06]"}`}>
                  {label}
                </button>
              ))}
            </div>
            <Select value={gas} onChange={(e) => setGas(e.target.value)} aria-label={t("gasLabel")} data-gas-filter wrapperClassName="inline-block" className={`${INPUT} h-10 min-w-[140px]`}>
              <option value="all">{t("gasAll")}</option>
              {marks.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {/* ── Table ── */}
        <div className="flex flex-col gap-4">
          {groups.length === 0 && <div className={`${CARD} p-8 text-center text-[13px] text-slate-500`}>{t("noResults")}</div>}
          {groups.map((group) => (
            <section key={group.mark} className={`${CARD} overflow-hidden`} data-gas-group={group.mark}>
              <div className="flex items-center justify-between gap-3 border-b border-slate-900/[.06] bg-slate-900/[.02] px-4 py-2.5 dark:border-white/[.06] dark:bg-white/[.02]">
                <span className="text-[14px] font-semibold tracking-[-.02em]">{group.mark}</span>
                <span className="text-[11.5px] text-slate-500 dark:text-slate-400">{t("rowsCount", { count: group.rows.length })}</span>
              </div>
              <div className={`hidden border-b border-slate-900/[.06] px-4 py-2 text-[10.5px] font-semibold tracking-[.07em] text-slate-400 uppercase dark:border-white/[.06] dark:text-slate-500 ${ROW_GRID}`} aria-hidden>
                <span>{t("colProduct")}</span>
                <span>{t("colPrice")}</span>
                <span>{t("colStock")}</span>
                <span>{t("colMode")}</span>
                <span />
              </div>
              {group.rows.map((p) => {
                const d = draftFor(p);
                const dirty = isDirty(p);
                const isArchived = Boolean(p.archivedAt);
                const rowBusy = pending && busy === `row:${p.id}`;
                const lockPrice = !canEditCatalog || isArchived;
                const lockRow = isArchived;
                const stockNow = Number.isInteger(num(d.stock)) ? num(d.stock) : p.stockQuantity;
                const priceNow = num(d.pricePerKg) >= 0 ? num(d.pricePerKg) : p.pricePerKg;
                const needsStock = !d.quoteOnly && !sellsFromCart(stockNow, priceNow, false);
                return (
                  <div key={p.id} className={`border-b border-slate-900/[.06] px-4 py-3.5 last:border-b-0 dark:border-white/[.06] ${isArchived ? "bg-slate-900/[.02] text-slate-500 dark:bg-white/[.02] dark:text-slate-400" : ""}`} data-product-row={p.sku} data-archived={isArchived ? "true" : undefined} data-dirty={dirty}>
                    <div className={ROW_GRID}>
                      {/* Product */}
                      <div className={`flex min-w-0 items-center gap-3 ${isArchived ? "opacity-75" : ""}`}>
                        {thumb(p)}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-[13.5px] font-semibold text-slate-900 dark:text-slate-100">{p.name}</span>
                            {salePill(p, stockNow, priceNow, d.quoteOnly)}
                            {p.priceEstimated && <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10.5px] font-semibold text-amber-700 dark:text-amber-300">{t("estimatedBadge")}</span>}
                          </div>
                          <div className="mt-0.5 truncate text-[11.5px] text-slate-500 dark:text-slate-400">
                            <span className="font-mono">{p.sku}</span> · {packLabel(p)}
                            {p.waitlistCount > 0 && (
                              <span className="ml-1.5 inline-flex items-center gap-1 text-blue-700 dark:text-blue-400">
                                <BellRing size={11} strokeWidth={2.2} />
                                {t("waiting", { count: p.waitlistCount })}
                              </span>
                            )}
                          </div>
                          {p.crmManaged && <div className="mt-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">{t("crmManaged")}</div>}
                          {isArchived && <div className="mt-0.5 text-[11px]">{t("historyCounts", { orders: p.orders, quotes: p.quotes })}</div>}
                        </div>
                      </div>

                      {/* Price */}
                      <div className="mt-3 md:mt-0">
                        {p.perKg ? (
                          <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-1.5">
                            <label>
                              <span className={`${LABEL} md:sr-only`}>{t("fieldPerKg")}</span>
                              <input className={INPUT} inputMode="decimal" value={d.pricePerKg} disabled={lockPrice || rowBusy} onChange={(e) => editPrice(p, d, "pricePerKg", e.target.value)} aria-label={`${t("fieldPerKg")} · ${p.sku}`} data-field={`${p.sku}:perKg`} />
                            </label>
                            <label>
                              <span className={`${LABEL} md:sr-only`}>{t("fieldTotal")}</span>
                              <input className={INPUT} inputMode="decimal" value={d.total} disabled={lockPrice || rowBusy} onChange={(e) => editPrice(p, d, "total", e.target.value)} aria-label={`${t("fieldTotal")} · ${p.sku}`} data-field={`${p.sku}:total`} />
                            </label>
                            <button type="button" onClick={() => setDraft(p, { ...d, pricePerKg: "0", total: "0.00" })} disabled={lockPrice || rowBusy || num(d.pricePerKg) === 0} title={t("setOnRequest")} data-on-request={p.sku} className={`${ICON_BTN} h-9 px-2 text-[11px]`}>
                              {t("onRequestShort")}
                            </button>
                          </div>
                        ) : (
                          <label className="block max-w-[160px]">
                            <span className={`${LABEL} md:sr-only`}>{t("fieldUnitPrice")}</span>
                            <input className={INPUT} inputMode="decimal" value={d.pricePerKg} disabled={lockPrice || rowBusy} onChange={(e) => setDraft(p, { ...d, pricePerKg: e.target.value, total: e.target.value })} aria-label={`${t("fieldUnitPrice")} · ${p.sku}`} data-field={`${p.sku}:perKg`} />
                          </label>
                        )}
                        <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400" data-row-price-note={p.sku}>
                          {num(d.pricePerKg) > 0 ? (p.perKg ? t("netPriceLine", { total: eur(cylinderGasPrice(num(d.pricePerKg), p.weightKg)), perKg: eur(num(d.pricePerKg)) }) : eur(num(d.pricePerKg))) : t("priceOnRequest")}
                          {p.cylinderDeposit > 0 && ` · ${t("plusDeposit", { deposit: eur(p.cylinderDeposit) })}`}
                        </div>
                      </div>

                      {/* Stock */}
                      <div className="mt-3 md:mt-0">
                        <span className={`${LABEL} md:sr-only`}>{t("fieldStock")}</span>
                        <div className="flex items-center gap-1">
                          <button type="button" onClick={() => setDraft(p, { ...d, stock: String(Math.max(0, stockNow - 1)) })} disabled={lockRow || rowBusy || stockNow === 0} aria-label={t("decrease", { sku: p.sku })} data-stock-minus={p.sku} className="flex h-9 w-8 flex-none items-center justify-center rounded-[10px] border border-slate-900/[.12] hover:bg-slate-900/[.05] disabled:opacity-35 dark:border-white/[.14]">
                            <Minus size={13} strokeWidth={2.4} />
                          </button>
                          <input className={`${INPUT} w-[60px] text-center font-semibold`} inputMode="numeric" value={d.stock} disabled={lockRow || rowBusy} onChange={(e) => setDraft(p, { ...d, stock: e.target.value.replace(/[^\d]/g, "") })} aria-label={t("stockFor", { sku: p.sku })} data-field={`${p.sku}:stock`} />
                          <button type="button" onClick={() => setDraft(p, { ...d, stock: String(stockNow + 1) })} disabled={lockRow || rowBusy} aria-label={t("increase", { sku: p.sku })} data-stock-plus={p.sku} className="flex h-9 w-8 flex-none items-center justify-center rounded-[10px] border border-slate-900/[.12] hover:bg-slate-900/[.05] disabled:opacity-35 dark:border-white/[.14]">
                            <Plus size={13} strokeWidth={2.4} />
                          </button>
                        </div>
                      </div>

                      {/* Purchase mode */}
                      <div className="mt-3 md:mt-0">
                        <span className={`${LABEL} md:sr-only`}>{t("modeLabel")}</span>
                        {modeToggle(d.quoteOnly, (q) => setDraft(p, { ...d, quoteOnly: q }), lockRow || rowBusy, p.sku)}
                        {/* Only while editing: a saved quote-only row already says so in its pill. */}
                        {!isArchived && dirty && needsStock && <div className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-400" data-cart-needs={p.sku}>{t("cartNeeds")}</div>}
                      </div>

                      {/* Actions */}
                      <div className="mt-3 flex flex-wrap items-center justify-end gap-1.5 md:mt-0">
                        {dirty ? (
                          <>
                            <button type="button" onClick={() => clearDraft(p.id)} disabled={rowBusy} className="h-9 rounded-[10px] px-2.5 text-[12px] font-semibold text-slate-500 hover:bg-slate-900/[.05] dark:hover:bg-white/[.06]" data-row-cancel={p.sku}>
                              {t("cancel")}
                            </button>
                            <button type="button" onClick={() => saveRow(p)} disabled={rowBusy} data-row-save={p.sku} className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-blue-700 px-3.5 text-[12.5px] font-semibold text-white hover:bg-blue-800 disabled:opacity-50">
                              {rowBusy && <Loader2 size={13} className="animate-spin" />}
                              {t("save")}
                            </button>
                          </>
                        ) : isArchived ? (
                          canEditCatalog && (
                            <button type="button" onClick={() => restore(p)} disabled={pending && busy === `restore:${p.id}`} data-restore-size={p.sku} className={ICON_BTN}>
                              {pending && busy === `restore:${p.id}` ? <Loader2 size={13} className="animate-spin" /> : <RotateCcw size={13} strokeWidth={2.1} />}
                              {t("restore")}
                            </button>
                          )
                        ) : (
                          <>
                            <button type="button" onClick={() => setEditor({ mode: "edit", product: p })} data-edit-product={p.sku} className={ICON_BTN} title={t("editFor", { sku: p.sku })}>
                              <Pencil size={13} strokeWidth={2.1} /> {t("edit")}
                            </button>
                            {canEditCatalog && (
                              <>
                                <button type="button" onClick={() => setEditor({ mode: "create", from: p })} data-duplicate-product={p.sku} className={`${ICON_BTN} w-9 px-0`} title={t("duplicateFor", { sku: p.sku })} aria-label={t("duplicateFor", { sku: p.sku })}>
                                  <Copy size={13} strokeWidth={2.1} />
                                </button>
                                <button type="button" onClick={() => setConfirmArchive(p)} disabled={pending && busy === `archive:${p.id}`} data-archive-product={p.sku} className={`${ICON_BTN} w-9 border-red-500/30 px-0 text-red-600 hover:bg-red-500/[.08] dark:text-red-400`} title={t("archiveFor", { sku: p.sku })} aria-label={t("archiveFor", { sku: p.sku })}>
                                  {pending && busy === `archive:${p.id}` ? <Loader2 size={13} className="animate-spin" /> : <Archive size={13} strokeWidth={2.1} />}
                                </button>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </section>
          ))}
        </div>
      </div>

      {editor && (
        <ProductEditor
          key={editor.mode === "edit" ? editor.product.id : `new:${editor.from?.id ?? ""}`}
          state={editor}
          canEditCatalog={canEditCatalog}
          locale={locale}
          onClose={() => setEditor(null)}
          onSaved={() => {
            setEditor(null);
            router.refresh();
          }}
          onArchive={(p) => setConfirmArchive(p)}
        />
      )}

      {/* ── Archive confirmation ── */}
      {confirmArchive && (
        <div className="fixed inset-0 z-[140] flex items-end justify-center bg-slate-950/50 p-4 backdrop-blur-sm md:items-center" onClick={() => setConfirmArchive(null)} data-archive-dialog-backdrop>
          <div role="alertdialog" aria-modal="true" aria-labelledby="archive-dialog-title" aria-describedby="archive-dialog-body" onClick={(e) => e.stopPropagation()} className="w-full max-w-[460px] rounded-[20px] bg-white p-5 shadow-[0_40px_100px_-30px_rgba(2,4,10,.6)] dark:bg-[#141518]" data-archive-dialog={confirmArchive.sku}>
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 flex-none items-center justify-center rounded-[12px] bg-red-500/[.1] text-red-600 dark:text-red-400">
                <Archive size={18} strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <h2 id="archive-dialog-title" className="m-0 text-[16px] font-semibold tracking-[-.02em]">
                  {t("archiveDialogTitle", { name: confirmArchive.name, sku: confirmArchive.sku })}
                </h2>
                <p id="archive-dialog-body" className="m-0 mt-1.5 text-[13px] leading-[1.55] text-slate-600 dark:text-slate-300">
                  {t("archiveDialogBody")}
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmArchive(null)} autoFocus className="h-10 rounded-[11px] px-4 text-[13px] font-semibold text-slate-600 hover:bg-slate-900/[.05] dark:text-slate-300 dark:hover:bg-white/[.06]" data-archive-cancel>
                {t("cancel")}
              </button>
              <button
                type="button"
                onClick={() => {
                  const p = confirmArchive;
                  setEditor(null);
                  archive(p);
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-[11px] bg-red-600 px-4 text-[13px] font-semibold text-white hover:bg-red-700"
                data-archive-confirm
              >
                <Archive size={14} strokeWidth={2.2} />
                {t("archiveDialogConfirm")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Full editor (slide-over) ────────────────────────────────────────────────

function ProductEditor({
  state,
  canEditCatalog,
  locale,
  onClose,
  onSaved,
  onArchive,
}: {
  state: EditorState;
  canEditCatalog: boolean;
  locale: string;
  onClose: () => void;
  onSaved: () => void;
  onArchive: (p: AdminProduct) => void;
}) {
  const t = useTranslations("AdminInventory");
  const tPack = useTranslations("Pack");
  const tProducts = useTranslations("Products");
  const format = useFormatter();
  const product = state.mode === "edit" ? state.product : null;
  const [form, setForm] = useState<Form>(() => (state.mode === "edit" ? formOf(state.product) : state.from ? duplicateOf(state.from) : blankForm()));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, startSaving] = useTransition();
  const eur = (n: number) => format.number(n, { style: "currency", currency: "EUR" });

  const perKg = form.category === "cylinders" || form.category === "blends";
  const lockCatalog = !canEditCatalog;
  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((f) => {
      const next = { ...f, [key]: value };
      const weight = num(next.weightKg);
      if (key === "total") {
        const total = num(value as string);
        if (weight > 0 && total >= 0) next.pricePerKg = String(perKgFromCylinderPrice(total, weight));
        next.priceEstimated = false;
      } else if (key === "pricePerKg") {
        const p = num(value as string);
        next.total = weight > 0 && p >= 0 ? money(cylinderGasPrice(p, weight)) : "";
        next.priceEstimated = false;
      } else if (key === "weightKg") {
        const p = num(next.pricePerKg);
        next.total = weight > 0 && p >= 0 ? money(cylinderGasPrice(p, weight)) : "";
      } else if (key === "onRequest") {
        next.pricePerKg = value === true ? "0" : "";
        next.total = value === true ? "0.00" : "";
        next.priceEstimated = false;
      }
      return next;
    });
    setErrors((e) => {
      const next = { ...e };
      delete next[key as string];
      if (key === "total") delete next.pricePerKg;
      return next;
    });
  };

  const save = () => {
    const local: Record<string, string> = {};
    const weightKg = perKg ? num(form.weightKg) : 1;
    const pricePerKg = form.onRequest ? 0 : num(form.pricePerKg);
    const deposit = num(form.cylinderDeposit);
    const stock = num(form.stockQuantity);
    const gwp = form.gwp.trim() === "" ? null : num(form.gwp);
    const purity = form.purity.trim() === "" ? null : num(form.purity);
    const lead = form.leadTimeDays.trim() === "" ? null : num(form.leadTimeDays);
    if (form.name.trim().length < 2) local.name = t("errName");
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{1,47}$/.test(form.sku.trim())) local.sku = t("errSku");
    if (!(weightKg > 0)) local.weightKg = t("errNetKg");
    if (!(pricePerKg >= 0)) local.pricePerKg = t("errPrice");
    if (!(deposit >= 0)) local.cylinderDeposit = t("errDeposit");
    if (!Number.isInteger(stock) || stock < 0) local.stockQuantity = t("errStock");
    if (gwp !== null && !(Number.isInteger(gwp) && gwp >= 0)) local.gwp = t("errGwp");
    if (purity !== null && !(purity >= 0 && purity <= 100)) local.purity = t("errPurity");
    if (lead !== null && !(Number.isInteger(lead) && lead >= 1 && lead <= 365)) local.leadTimeDays = t("errLead");
    setErrors(local);
    if (Object.keys(local).length) return;

    startSaving(async () => {
      const result = await upsertVariant({
        ...(product ? { id: product.id } : {}),
        name: form.name.trim(),
        sku: form.sku.trim(),
        category: form.category as (typeof PRODUCT_CATEGORIES)[number],
        containerType: form.containerType,
        weightKg,
        pricePerKg,
        priceEstimated: pricePerKg > 0 && form.priceEstimated,
        cylinderDeposit: deposit,
        stockQuantity: stock,
        quoteOnly: form.quoteOnly,
        leadTimeDays: lead,
        gwpClass: form.gwpClass as (typeof SAFETY_CLASSES)[number],
        gwp,
        purity,
      }).catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : String(e), field: undefined }));
      if (!result.ok) {
        // A field error is shown under its field; a toast would sit on top of
        // the drawer's Save button (bottom-right) until it timed out.
        if (result.field && result.field in form) setErrors({ [result.field]: result.error });
        else toast.error(result.error);
        return;
      }
      // The family key has its own action (it regroups the size selector).
      if (canEditCatalog && (product ? (product.familyKey ?? "") !== form.familyKey.trim() : form.familyKey.trim() !== "")) {
        const moved = await setVariantFamily({ productId: result.id, familyKey: form.familyKey.trim() });
        if (!moved.ok) toast.error(moved.error);
      }
      toast.success(result.created ? t("addedSku", { sku: result.sku }) : t("savedSku", { sku: result.sku }));
      onSaved();
    });
  };

  const err = (key: string) =>
    errors[key] ? (
      <span className="mt-1 block text-[11px] font-medium text-red-600 dark:text-red-400" data-field-error={key}>
        {errors[key]}
      </span>
    ) : null;
  const tone = (key: string) => (errors[key] ? "border-red-500 dark:border-red-400" : "");
  const section = "border-t border-slate-900/[.07] pt-5 dark:border-white/[.08]";
  const h3 = "m-0 mb-3 text-[12px] font-semibold tracking-[.08em] text-slate-500 uppercase dark:text-slate-400";
  const fact = (label: string, value: string, testId: string) => (
    <div className="rounded-[10px] bg-slate-900/[.035] px-3 py-2 dark:bg-white/[.04]" data-fact={testId}>
      <div className="text-[10.5px] font-semibold tracking-[.05em] text-slate-500 uppercase dark:text-slate-400">{label}</div>
      <div className="mt-0.5 text-[12.5px] font-semibold">{value}</div>
    </div>
  );
  const total = num(form.total);
  const url = product ? `/${locale}/products/${product.id}` : null;

  return (
    <div className="fixed inset-0 z-[130] flex justify-end bg-slate-950/40 backdrop-blur-[2px]" onClick={onClose} data-editor-backdrop>
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-editor-title"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-[620px] flex-col bg-white shadow-[-30px_0_80px_-30px_rgba(2,4,10,.5)] dark:bg-[#141518]"
        data-product-editor={product ? product.sku : "new"}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-900/[.07] px-5 py-4 dark:border-white/[.08]">
          <div className="min-w-0">
            <p className="m-0 text-[11px] font-semibold tracking-[.08em] text-slate-400 uppercase">{product ? t("editorEdit") : state.mode === "create" && state.from ? t("editorDuplicate", { sku: state.from.sku }) : t("editorNew")}</p>
            <h2 id="product-editor-title" className="m-0 mt-1 truncate text-[19px] font-semibold tracking-[-.03em]">
              {form.name.trim() || t("untitled")}
              {product && <span className="ml-2 font-mono text-[12px] font-normal text-slate-500">{product.sku}</span>}
            </h2>
          </div>
          <button type="button" onClick={onClose} aria-label={t("close")} className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-slate-900/5 text-slate-600 hover:bg-slate-900/10 dark:bg-white/5 dark:text-slate-300" data-editor-close>
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          {/* General */}
          <section>
            <h3 className={h3}>{t("secGeneral")}</h3>
            <div className="grid grid-cols-2 gap-3">
              <label className="col-span-2">
                <span className={LABEL}>{t("fieldName")}</span>
                <input className={`${INPUT} ${tone("name")}`} value={form.name} disabled={lockCatalog} onChange={(e) => set("name", e.target.value)} data-editor-field="name" />
                <span className="mt-1 block text-[11px] text-slate-500">{t("nameHint")}</span>
                {err("name")}
              </label>
              <label>
                <span className={LABEL}>{t("fieldSku")}</span>
                <input className={`${INPUT} font-mono uppercase ${tone("sku")}`} value={form.sku} disabled={lockCatalog} onChange={(e) => set("sku", e.target.value)} data-editor-field="sku" />
                {err("sku")}
              </label>
              <label>
                <span className={LABEL}>{t("fieldCategory")}</span>
                <Select className={INPUT} value={form.category} disabled={lockCatalog} onChange={(e) => set("category", e.target.value)} data-editor-field="category">
                  {PRODUCT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {tProducts(`cat${c[0].toUpperCase()}${c.slice(1)}`)}
                    </option>
                  ))}
                </Select>
              </label>
              <label>
                <span className={LABEL}>{t("fieldContainer")}</span>
                <Select className={INPUT} value={form.containerType} disabled={lockCatalog || !perKg} onChange={(e) => set("containerType", e.target.value as ContainerType)} data-editor-field="containerType">
                  {CONTAINER_TYPES.map((c) => (
                    <option key={c} value={c}>
                      {tPack(`container_${c}`)}
                    </option>
                  ))}
                </Select>
              </label>
              <label>
                <span className={LABEL}>{t("fieldNetKg")}</span>
                <input className={`${INPUT} ${tone("weightKg")}`} inputMode="decimal" value={perKg ? form.weightKg : "1"} disabled={lockCatalog || !perKg} onChange={(e) => set("weightKg", e.target.value)} placeholder="0.8 · 1.7 · 10 · 950" data-editor-field="weightKg" />
                {!perKg && <span className="mt-1 block text-[11px] text-slate-500">{t("perUnitHint")}</span>}
                {err("weightKg")}
              </label>
              <div className="col-span-2 rounded-[12px] border border-slate-900/[.08] p-3 dark:border-white/[.1]" data-editor-url>
                <span className={LABEL}>{t("fieldUrl")}</span>
                {url ? (
                  <div className="flex items-center gap-2">
                    <code className="min-w-0 flex-1 truncate text-[12px]">{url}</code>
                    <a href={url} target="_blank" rel="noreferrer" className={`${ICON_BTN} h-8`}>
                      <ExternalLink size={12} /> {t("open")}
                    </a>
                  </div>
                ) : (
                  <div className="text-[12px] text-slate-500">{t("urlOnCreate")}</div>
                )}
                <p className="m-0 mt-1.5 text-[11px] leading-[1.5] text-slate-500">{t("urlHint")}</p>
              </div>
            </div>
          </section>

          {/* Pricing, stock & availability */}
          <section className={`${section} mt-5`}>
            <h3 className={h3}>{t("secPricing")}</h3>
            <label className="mb-3 flex items-center gap-2 text-[13px] font-medium">
              <input type="checkbox" checked={form.onRequest} disabled={lockCatalog} onChange={(e) => set("onRequest", e.target.checked)} data-editor-field="onRequest" className="h-4 w-4 accent-blue-700" />
              {t("onRequestToggle")}
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label>
                <span className={LABEL}>{perKg ? t("fieldPerKg") : t("fieldUnitPrice")}</span>
                <input className={`${INPUT} ${tone("pricePerKg")}`} inputMode="decimal" value={form.onRequest ? "" : form.pricePerKg} placeholder={form.onRequest ? t("priceOnRequest") : ""} disabled={lockCatalog || form.onRequest} onChange={(e) => set("pricePerKg", e.target.value)} data-editor-field="pricePerKg" />
                {err("pricePerKg")}
              </label>
              {perKg && (
                <label>
                  <span className={LABEL}>{t("fieldTotal")}</span>
                  <input className={INPUT} inputMode="decimal" value={form.onRequest ? "" : form.total} placeholder={form.onRequest ? t("priceOnRequest") : ""} disabled={lockCatalog || form.onRequest} onChange={(e) => set("total", e.target.value)} data-editor-field="total" />
                </label>
              )}
              <div className="col-span-2 text-[12px] text-slate-500" data-editor-price-line>
                {!form.onRequest && total > 0 ? (perKg ? t("netPriceLine", { total: eur(total), perKg: eur(num(form.pricePerKg)) }) : eur(num(form.pricePerKg))) : t("onRequestNote")}
              </div>
              {!form.onRequest && (
                <label className="col-span-2 flex items-center gap-2 text-[12.5px]">
                  <input type="checkbox" checked={form.priceEstimated} disabled={lockCatalog} onChange={(e) => set("priceEstimated", e.target.checked)} data-editor-field="priceEstimated" className="h-4 w-4 accent-amber-600" />
                  {t("estimatedToggle")}
                </label>
              )}
              <label>
                <span className={LABEL}>{t("fieldDeposit")}</span>
                <input className={`${INPUT} ${tone("cylinderDeposit")}`} inputMode="decimal" value={form.cylinderDeposit} onChange={(e) => set("cylinderDeposit", e.target.value)} data-editor-field="cylinderDeposit" />
                <span className="mt-1 block text-[11px] text-slate-500">{t("depositHint")}</span>
                {err("cylinderDeposit")}
              </label>
              <label>
                <span className={LABEL}>{t("fieldStock")}</span>
                <input className={`${INPUT} ${tone("stockQuantity")}`} inputMode="numeric" value={form.stockQuantity} onChange={(e) => set("stockQuantity", e.target.value.replace(/[^\d]/g, ""))} data-editor-field="stockQuantity" />
                {err("stockQuantity")}
              </label>
              <div>
                <span className={LABEL}>{t("modeLabel")}</span>
                <div role="radiogroup" aria-label={t("modeLabel")} className={`${SEG} w-fit`} data-editor-mode>
                  {([false, true] as const).map((q) => (
                    <button key={String(q)} type="button" role="radio" aria-checked={form.quoteOnly === q} onClick={() => set("quoteOnly", q)} data-mode={q ? "quote" : "cart"} className={`h-8 rounded-[9px] px-2.5 text-[12px] font-semibold whitespace-nowrap ${form.quoteOnly === q ? (q ? "bg-sky-600 text-white" : "bg-emerald-600 text-white") : "text-slate-600 dark:text-slate-300"}`}>
                      {q ? t("modeQuote") : t("modeCart")}
                    </button>
                  ))}
                </div>
                <span className="mt-1 block text-[11px] leading-[1.45] text-slate-500">{form.quoteOnly ? t("modeQuoteHint") : t("modeCartHint")}</span>
              </div>
              <label>
                <span className={LABEL}>{t("fieldLead")}</span>
                <input className={`${INPUT} ${tone("leadTimeDays")}`} inputMode="numeric" value={form.leadTimeDays} placeholder={String(QUOTE_LEAD_TIME_DAYS)} onChange={(e) => set("leadTimeDays", e.target.value.replace(/[^\d]/g, ""))} data-editor-field="leadTimeDays" />
                <span className="mt-1 block text-[11px] text-slate-500">{t("leadHint", { days: num(form.leadTimeDays) > 0 ? num(form.leadTimeDays) : QUOTE_LEAD_TIME_DAYS })}</span>
                {err("leadTimeDays")}
              </label>
            </div>
            <p className="m-0 mt-3 text-[11px] leading-[1.5] text-slate-500">{t("noTiersHint")}</p>
          </section>

          {/* Technical & compliance */}
          <section className={`${section} mt-5`}>
            <h3 className={h3}>{t("secTechnical")}</h3>
            <div className="grid grid-cols-3 gap-3">
              <label>
                <span className={LABEL}>{t("fieldSafety")}</span>
                <Select className={INPUT} value={form.gwpClass} disabled={lockCatalog} onChange={(e) => set("gwpClass", e.target.value)} data-editor-field="gwpClass">
                  {SAFETY_CLASSES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </label>
              <label>
                <span className={LABEL}>{t("fieldGwp")}</span>
                <input className={`${INPUT} ${tone("gwp")}`} inputMode="numeric" value={form.gwp} disabled={lockCatalog} onChange={(e) => set("gwp", e.target.value)} data-editor-field="gwp" />
                {err("gwp")}
              </label>
              <label>
                <span className={LABEL}>{t("fieldPurity")}</span>
                <input className={`${INPUT} ${tone("purity")}`} inputMode="decimal" value={form.purity} placeholder="99.9" disabled={lockCatalog} onChange={(e) => set("purity", e.target.value)} data-editor-field="purity" />
                {err("purity")}
              </label>
            </div>
            <p className="m-0 mb-2 mt-4 text-[11.5px] leading-[1.5] text-slate-500">{t("derivedHint")}</p>
            {product ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {fact(t("factGas"), product.mark ?? "—", "gas")}
                {fact(t("factUn"), product.un ? `UN ${product.un}` : "—", "un")}
                {fact(t("factSds"), product.sds ? t("factSdsFile") : t("factOnRequest"), "sds")}
                {fact(t("factFgas"), product.fgas ? t("factFgasYes") : t("factFgasNo"), "fgas")}
                {fact(t("factModel"), product.hasModel ? t("factYes") : t("factPlaceholder"), "model")}
                {fact(t("factImage"), product.imageSrc ? t("factYes") : t("factPlaceholder"), "image")}
              </div>
            ) : (
              <div className="text-[12px] text-slate-500">{t("derivedAfterSave")}</div>
            )}
          </section>

          {/* Visibility */}
          <section className={`${section} mt-5`}>
            <h3 className={h3}>{t("secVisibility")}</h3>
            {product ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-slate-900/[.08] p-3 dark:border-white/[.1]">
                <div className="text-[12.5px]">
                  <div className="font-semibold">{t("visibleActive")}</div>
                  <div className="text-slate-500">{t("historyCounts", { orders: product.orders, quotes: product.quotes })}</div>
                </div>
                {canEditCatalog && (
                  <button type="button" onClick={() => onArchive(product)} className={`${ICON_BTN} border-red-500/30 text-red-600 hover:bg-red-500/[.08] dark:text-red-400`} data-editor-archive>
                    <Archive size={13} /> {t("archive")}
                  </button>
                )}
              </div>
            ) : (
              <div className="text-[12px] text-slate-500">{t("visibleNew")}</div>
            )}
            <label className="mt-3 block">
              <span className={LABEL}>{t("familyKeyLabel")}</span>
              <input className={`${INPUT} font-mono text-[12px]`} value={form.familyKey} disabled={lockCatalog} placeholder={t("familyKeyPlaceholder")} onChange={(e) => set("familyKey", e.target.value)} data-editor-field="familyKey" />
              <span className="mt-1 block text-[11px] leading-[1.5] text-slate-500">{t("familyKeyHint")}</span>
            </label>
            <p className="m-0 mt-3 text-[11px] leading-[1.5] text-slate-500">{t("orderingHint")}</p>
          </section>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-900/[.07] px-5 py-3.5 dark:border-white/[.08]">
          <button type="button" onClick={onClose} className="h-10 rounded-[11px] px-4 text-[13px] font-semibold text-slate-600 hover:bg-slate-900/[.05] dark:text-slate-300" data-editor-cancel>
            {t("cancel")}
          </button>
          <button type="button" onClick={save} disabled={saving} className="inline-flex h-10 items-center gap-1.5 rounded-[11px] bg-blue-700 px-5 text-[13px] font-semibold text-white hover:bg-blue-800 disabled:opacity-50" data-editor-save>
            {saving && <Loader2 size={14} className="animate-spin" />}
            {product ? t("save") : t("create")}
          </button>
        </div>
      </aside>
    </div>
  );
}

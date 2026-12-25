"use client";

import { cylinderGasPrice } from "@/lib/pricing";
import { isPurchasable, isQuoteOnly, leadTimeOf } from "@/lib/waitlist";
import { openQuoteRequest } from "@/lib/quoteRequest";
import { GAS_SAFETY, adrFor } from "@/lib/sdsLibrary";
import { normalizeMark } from "@/lib/gasMarks";
import { showSizeInUrl } from "@/lib/productFamily";
import { adminWhatsAppLink, hasAdminWhatsApp } from "@/lib/whatsapp";
import { requiresFgasCertificate } from "@/lib/fgasSubstances";
import MobileTopBar from "./MobileTopBar";
import StockNotifyBlock from "./StockNotifyBlock";
import StockNotifyModal from "./StockNotifyModal";
import FavoriteButton from "./FavoriteButton";
import PdpValueStrip from "./PdpValueStrip";
import { PdpMobileSummary, PdpMobileTrust } from "./PdpMobile";
import ShippingQuoteButton from "./ShippingQuoteButton";
import { useVisitorCountry } from "@/lib/hooks/useVisitorCountry";
import { countryName } from "@/lib/countries";
import { linesText } from "@/lib/shippingQuote";
import AdminRestockTest from "./AdminRestockTest";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { AnimatePresence, motion } from "framer-motion";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  FlaskConical,
  MessageCircle,
  Minus,
  Plus,
  Receipt,
  Send,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Truck,
  ArrowLeft,
  BellRing,
  Boxes,
} from "lucide-react";
import Header from "./Header";
import { usePackLabel } from "@/lib/hooks/usePackLabel";
import { keepUnits } from "@/lib/keepUnits";
import AuthModal from "./AuthModal";
import { Link } from "@/i18n/navigation";
import { useCartStore } from "@/lib/store/cart";
import { cartItem, itemsValue, trackEvent } from "@/lib/analytics";
import { checkCompatibility, type CompatibilityResult } from "@/lib/actions/compatibility";
import { imagePathForProduct, modelPathForProduct } from "@/lib/productMedia";
import { adPriceOptions, pdpFactsFor, pdpFaq } from "@/lib/pdpContent";
import Image from "next/image";
import ProductThumbnail from "./ProductThumbnail";
import { productDocument, type ProductDocumentType } from "@/lib/productDocuments";
import type { StoreProduct } from "@/lib/data";

// WebGL has no business in the server bundle, and the viewer pulls in
// three + drei — keep it out of the page's initial JS.
const ProductModelViewer = dynamic(() => import("./3d/ProductModelViewer"), { ssr: false });

/* Stage light follows the product: A2L low-GWP = emerald, A1 = cyan, gear = blue. */
const brandFor = (p: StoreProduct) =>
  p.gwpClass === "A2L"
    ? { glow: "#34d399", glow2: "#22d3ee" }
    : p.gwpClass === "A1"
      ? { glow: "#22d3ee", glow2: "#2563eb" }
      : { glow: "#60a5fa", glow2: "#7c3aed" };

const STOCK_BADGE = {
  in: { key: "stockIn", dot: "#34d399", cls: "border-[rgba(16,185,129,.3)] bg-[rgba(16,185,129,.14)] text-[#047857] dark:text-[#34d399] shadow-[0_0_18px_-6px_#34d399]" },
  low: { key: "stockLow", dot: "#fbbf24", cls: "border-[rgba(245,158,11,.32)] bg-[rgba(245,158,11,.15)] text-[#a34a08] dark:text-[#fbbf24] shadow-[0_0_18px_-6px_#fbbf24]" },
  order: { key: "stockOrder", dot: "#22d3ee", cls: "border-[rgba(56,189,248,.3)] bg-[rgba(56,189,248,.14)] text-[#0369a1] dark:text-[#38bdf8] shadow-[0_0_18px_-6px_#22d3ee]" },
  out: { key: "stockOut", dot: "#f87171", cls: "border-[rgba(248,113,113,.32)] bg-[rgba(239,68,68,.12)] text-[#b91c1c] dark:text-[#fca5a5] shadow-[0_0_18px_-6px_#f87171]" },
} as const;

const RELATED_OUTLINE = (
  <span className="absolute inset-0 grid place-items-center">
    <span className="block h-[84px] w-[42px] rounded-t-[22px] rounded-b-md border border-dashed border-slate-900/[.22] bg-[linear-gradient(118deg,rgba(255,255,255,.96),rgba(241,245,249,.7))] dark:border-white/[.26] dark:bg-[linear-gradient(118deg,rgba(255,255,255,.1),rgba(255,255,255,.03))]" />
  </span>
);

const RELATED_TINTS =["#22d3ee", "#34d399", "#60a5fa", "#a78bfa", "#34d399", "#22d3ee"];

// Which of these a product actually has is decided by lib/productDocuments;
// a row with no file behind it renders as "on request", not as a dead link.
const DOCS = [
  { id: "sds", nameKey: "docSds", icon: FileText },
  { id: "adr", nameKey: "docAdr", icon: Truck },
  { id: "coa", nameKey: "docCoa", icon: FlaskConical },
] as const satisfies readonly { id: ProductDocumentType; nameKey: string; icon: unknown }[];

const QUICK_QTY = [1, 5, 10] as const;

/** Standard / regulation names ("F-Gas", "T-PED", "EN 13322-1", "F-Gase-VO") never split across lines. */
const TERM = /(EN \d+-\d+|\b[FT]-\p{L}+(?:-\p{L}+)?)/u;
function keepTerms(text: string) {
  return text.split(TERM).map((part, i) => (i % 2 ? <span key={i} className="whitespace-nowrap">{part}</span> : part));
}

/** "Request quote" — the primary action for a size that is available on order (no cart). */
function RequestQuoteButton({ onClick, label, className = "" }: { onClick: () => void; label: string; className?: string }) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      data-request-quote
      className={`flex min-w-0 flex-1 items-center justify-center gap-2 rounded-2xl bg-blue-700 px-4 max-md:px-2.5 text-[15px] font-semibold tracking-[-.02em] text-white shadow-[0_18px_38px_-18px_var(--glow-700)] transition-[background-color,box-shadow] duration-300 hover:bg-blue-800 hover:shadow-[0_26px_52px_-18px_var(--glow-700),0_0_34px_-8px_var(--glow-700)] ${className}`}
    >
      <FileText size={17} strokeWidth={2} className="flex-none max-[379px]:hidden" />
      <span className="truncate">{label}</span>
    </motion.button>
  );
}

/** The primary action, shared by the inline buy row and the phone's sticky bar. */
function AddToCartButton({ added, onClick, label, addedLabel, className = "" }: { added: boolean; onClick: () => void; label: string; addedLabel: string; className?: string }) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      data-add-to-cart
      className={`flex min-w-0 flex-1 items-center justify-center gap-2 rounded-2xl px-4 max-md:px-2.5 text-[15px] font-semibold tracking-[-.02em] text-white transition-[background-color,box-shadow] duration-300 ${
        added
          ? "bg-green-600 shadow-[0_26px_52px_-18px_#16a34a,0_0_34px_-8px_#16a34a]"
          : "bg-blue-700 shadow-[0_18px_38px_-18px_var(--glow-700)] hover:bg-blue-800 hover:shadow-[0_26px_52px_-18px_var(--glow-700),0_0_34px_-8px_var(--glow-700)]"
      } ${className}`}
    >
      {added ? <Check size={17} strokeWidth={2.4} className="flex-none max-[379px]:hidden" /> : <ShoppingCart size={17} strokeWidth={2} className="flex-none max-[379px]:hidden" />}
      <span className="truncate">{added ? addedLabel : label}</span>
    </motion.button>
  );
}

interface ProductDetailProps {
  product: StoreProduct;
  related: StoreProduct[];
  /** Every size of this product (its family), smallest first; includes `product`. */
  variants: StoreProduct[];
}

export default function ProductDetail({ product: initialProduct, related, variants }: ProductDetailProps) {
  const locale = useLocale();
  const t = useTranslations("ProductDetail");
  const tProducts = useTranslations("Products");
  const tShip = useTranslations("ShippingQuote");
  const tCat = useTranslations("Categories");
  const tHome = useTranslations("HomeDesktop");
  const tPack = useTranslations("Pack");
  // Localized size ("13,61 кг · балон"); weightLabel is the catalog's English "13.61 kg cylinder".
  const pack = usePackLabel();
  const packOf = (p: Pick<StoreProduct, "weightKg" | "containerType" | "pricedPerKg">) => pack(p.weightKg, p.containerType, p.pricedPerKg);
  const format = useFormatter();
  const addItem = useCartStore((s) => s.addItem);

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [aiOpen, setAiOpen] = useState(false);
  const [aiQuery, setAiQuery] = useState("");
  const [aiResult, setAiResult] = useState<Extract<CompatibilityResult, { ok: true }> | null>(null);
  const [aiPending, startAi] = useTransition();
  const [relAdded, setRelAdded] = useState<string[]>([]);
  const railRef = useRef<HTMLDivElement>(null);

  // The size selector. Each size is its own row with its own SKU, price,
  // weight, deposit and stock, so `product` below is simply the chosen row:
  // the price, net weight, spec sheet, stock badge, waitlist and cart line
  // all follow the selection with no request and no reload.
  const [selectedId, setSelectedId] = useState(initialProduct.id);
  const product = useMemo(
    () => variants.find((v) => v.id === selectedId) ?? initialProduct,
    [variants, selectedId, initialProduct]
  );
  const selectSize = (id: string) => {
    setSelectedId(id);
    setAdded(false);
    showSizeInUrl(id);
  };

  const brand = brandFor(product);

  // ─── Single source of truth for availability ───
  // Every availability-dependent branch in this render — the badge, the
  // spec sheet's Availability row and the action area — reads these, so
  // they cannot contradict each other. On the shelf → in / low, "Add to
  // cart" up to the shelf count; priced but not on the shelf → "Available
  // on order · 14+ days", "Request quote" (never the cart: lib/orders
  // refuses it); unpriced and off the shelf → out, the waitlist.
  const isAvailable = isPurchasable(product);
  const quoteOnly = isQuoteOnly(product);
  const priced = product.pricePerKg > 0;
  const stockKey = isAvailable ? (product.stockLevel === "low" ? "low" : "in") : quoteOnly ? "order" : "out";
  const stock = STOCK_BADGE[stockKey];
  /** The stepper's ceiling: the shelf count when it goes in the cart. */
  const maxQty = isAvailable ? Math.max(1, Math.min(99, product.stockQuantity)) : 99;
  const shownQty = Math.min(qty, maxQty);
  const eur = (value: number) => format.number(value, { style: "currency", currency: "EUR" });

  // One price per size: the container's gas figure, pricePerKg × weightKg.
  // There is no quantity discount — the volume tiers that used to sit here
  // were never applied at checkout (prepareOrder prices from the row), so
  // the cart showed a discount the order then didn't give.
  const unitPerKg = product.pricePerKg;
  const unitPrice = cylinderGasPrice(unitPerKg, product.weightKg);

  // GA4 view_item: on load, and for each pack size the buyer switches to —
  // once per SKU per page (a Set, not an effect re-run, decides), so
  // re-renders and switching back don't count the same view twice.
  // Price on request → price and value 0.
  const viewedSkus = useRef(new Set<string>());
  useEffect(() => {
    if (viewedSkus.current.has(product.sku)) return;
    viewedSkus.current.add(product.sku);
    const item = cartItem(
      { sku: product.sku, name: product.name, variant: product.weightLabel, pricePerKg: priced ? unitPerKg : 0, weightKg: product.weightKg },
      1
    );
    trackEvent("view_item", { currency: "EUR", value: itemsValue([item]), items: [item] });
  }, [product.sku, product.name, product.weightLabel, product.weightKg, priced, unitPerKg]);

  // Which .glb this product gets, resolved from its refrigerant mark. Null
  // for equipment/services, which fall back to the design's stylized
  // parallax cylinder. Resolved here rather than inside the viewer because
  // the stage's mouse-tilt has to know whether OrbitControls owns the
  // pointer — see onStageMove.
  const modelPath = useMemo(() => modelPathForProduct(product), [product]);
  const has3dModel = modelPath !== null;
  // Every size's model (some sizes have their own, e.g. R-134a 2–950 kg), so
  // the stage can preload them and a size switch is a swap, not a download.
  const variantModelPaths = useMemo(
    () => [...new Set(variants.map((v) => modelPathForProduct(v)).filter((p): p is string => p !== null))],
    [variants]
  );

  // The heading's size ("12 kg" / "12 кг") and the facts the FAQ and the
  // route's <head> / JSON-LD are built from (lib/pdpContent — one builder, so
  // the structured data says exactly what this page shows).
  const pdpFacts = pdpFactsFor(product, (v, o) => format.number(v, o), tPack);
  const sizeText = pdpFacts.size;
  const sdsFile = pdpFacts.sds;
  const faq = pdpFaq(t, pdpFacts);

  // The catalogue still of this size (same .glb, camera and pose as the
  // viewer — scripts/render-model-images.mjs). It is in the server HTML, so
  // the stage shows the cylinder at first paint instead of an empty box while
  // the 3D bundle loads; the canvas paints over it and a CSS rule
  // (globals.css, [data-stage-still]) drops it once a model is on stage.
  const stillSrc = imagePathForProduct(product);

  // "Ask / order via WhatsApp": the chat opens with the quantity, this product
  // and size, the visitor's likely country and the question about ADR
  // delivery, in the page's language. A plain wa.me link inside
  // [data-contact-location="pdp"], so B2BClickTracker reports it once
  // (GA4 b2b_contact_click, Ads contactClick, Meta Contact) — not tracked here too.
  const waPrice = (v: number) => format.number(v, adPriceOptions(v));
  const waSize = `${format.number(product.weightKg, { maximumFractionDigits: 2 })} kg`;
  const visitorCountry = useVisitorCountry();
  const quoteLines = [{ sku: product.sku, label: product.pricedPerKg ? `${product.name} ${waSize}` : product.name, qty: shownQty }];
  const waHref = hasAdminWhatsApp()
    ? adminWhatsAppLink(
        !priced
          ? t("waMessageNoPrice", { name: product.name, size: waSize })
          : visitorCountry
            ? tShip("waMessage", { items: linesText(quoteLines), country: countryName(visitorCountry, locale) })
            : tShip("waMessageNoCountry", { items: linesText(quoteLines) })
      )
    : null;
  // On the shelf and delivered at carrier rates: the freight is unknown until
  // it is quoted, so the page offers the quote itself (3 fields).
  const quotesFreight = isAvailable && product.taxInclusive;
  const deposit = product.cylinderDeposit > 0 ? eur(product.cylinderDeposit) : null;

  // Ordering facts — each shown only where it holds for this size:
  //  • compliance: the T-PED / EN 13322-1 claim only on refillable (deposit)
  //    cylinders of 10 kg and up — certification of the smaller sizes isn't
  //    confirmed — with the SDS & CoA line under it; elsewhere SDS & CoA alone.
  //    Always "on request": a CoA belongs to a batch and we hold none on file;
  //  • guest checkout and stock only when it can go in the cart (the value
  //    strip already names the warehouse where it is shown);
  //  • the F-Gas check only for gases that need one.
  const docsLabel = t("trustDocsOnRequest");
  const tped = product.containerType === "Cylinder" && product.cylinderDeposit > 0 && product.weightKg >= 10;
  const facts: { key: string; title: string; detail?: string; icon: typeof Check }[] = [
    tped ? { key: "Tped", title: t("factTped"), detail: t("factTpedDetail", { docs: docsLabel }), icon: ShieldCheck } : { key: "Docs", title: docsLabel, icon: FileText },
    ...(isAvailable ? [{ key: "Guest", title: t("factGuest"), detail: t("factGuestDetail"), icon: Check }, ...(quotesFreight ? [] : [{ key: "Stock", title: t("factStock"), detail: t("factStockDetail"), icon: Truck }])] : []),
    ...(requiresFgasCertificate(product) ? [{ key: "Fgas", title: t("factFgas"), detail: t("factFgasDetail"), icon: ShieldCheck }] : []),
  ];

  // CAS / UN from the SDS library (lib/sdsLibrary — sourced per cell); blends list each component's CAS.
  const safetyRow = GAS_SAFETY.find((g) => normalizeMark(g.key) === normalizeMark(product.type)) ?? null;

  // ─── Phones: the sticky "Add to cart" bar ───
  // Shown once the inline buy row has scrolled up out of view (reading the
  // specs, documents, handling) and hidden again over the footer, so it
  // never sits on the footer's last links. It docks on top of the 64 px tab
  // bar; the cookie banner lives at the top of the screen on phones.
  const actionRef = useRef<HTMLDivElement>(null);
  const [stickyOn, setStickyOn] = useState(false);
  useEffect(() => {
    const action = actionRef.current;
    if (!action || typeof IntersectionObserver === "undefined") return;
    let actionAbove = false;
    let footerVisible = false;
    const sync = () => setStickyOn(actionAbove && !footerVisible);
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.target === action) actionAbove = !e.isIntersecting && e.boundingClientRect.top < 0;
        else footerVisible = e.isIntersecting;
      }
      sync();
    });
    io.observe(action);
    const footer = document.querySelector("[data-footer]");
    if (footer) io.observe(footer);
    return () => io.disconnect();
  }, [isAvailable, quoteOnly]);

  // Phones, more than three sizes: a snap rail that always shows exactly three
  // whole cards. It starts at the first size and only moves when the selected
  // one is out of view (scrollLeft only — scrollIntoView would also move the
  // page). `railAt` = the first card in view, for the dots under it.
  const chipsRef = useRef<HTMLDivElement>(null);
  const sizeRail = variants.length > 3;
  const [railAt, setRailAt] = useState(0);
  useEffect(() => {
    const row = chipsRef.current;
    const chip = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!row || !chip || row.scrollWidth <= row.clientWidth) return;
    const start = chip.offsetLeft - row.offsetLeft;
    if (start < row.scrollLeft - 1) row.scrollLeft = start;
    else if (start + chip.offsetWidth > row.scrollLeft + row.clientWidth + 1) row.scrollLeft = start + chip.offsetWidth - row.clientWidth;
  }, [selectedId]);

  const categoryKey =
    { cylinders: "cylTitle", blends: "blendTitle", equipment: "eqTitle", recovery: "recTitle" }[product.category] ?? "cylTitle";

  // The technical & compliance sheet — only data the shop holds: the
  // catalogue row, the SDS library's regulatory identifiers (lib/sdsLibrary:
  // Annex I name, formula or blend shares, UN number, ADR class from the
  // safety class, CAS) and the same T-PED / documents rules as the facts
  // strip. No hardware specs (valve threads, test pressure…): none are on file.
  // Cheap to rebuild every render, so no memo.
  const adr = safetyRow ? adrFor(safetyRow) : null;
  const specs = [
    { label: t("specRefrigerant"), value: safetyRow?.annex ? `${product.type} (${safetyRow.annex})` : product.type },
    ...(safetyRow?.formula ? [{ label: t("specFormula"), value: safetyRow.formula }] : []),
    ...(safetyRow?.blend ? [{ label: t("specBlend"), value: `${safetyRow.blend.parts} · ${safetyRow.blend.shares} %` }] : []),
    { label: t("specNetWeight"), value: packOf(product) },
    ...(tped ? [{ label: t("specCylinder"), value: "T-PED / EN 13322-1" }] : []),
    ...(product.cylinderDeposit > 0 ? [{ label: t("depositLabel"), value: `${waPrice(product.cylinderDeposit)} · ${t("specDepositRefundable")}` }] : []),
    { label: tProducts("specPurity"), value: product.purity !== null ? `${product.purity}%` : tProducts("na") },
    { label: tProducts("specGwp"), value: product.gwp !== null ? String(product.gwp) : tProducts("na") },
    { label: t("specSafety"), value: product.gwpClass && product.gwpClass !== "n/a" ? product.gwpClass : tProducts("na") },
    ...(safetyRow && adr
      ? [
          { label: t("specUn"), value: `UN ${safetyRow.un}` },
          { label: t("specAdr"), value: `${adr.adrClass} (${adr.classCode})` },
          { label: t("specCas"), value: safetyRow.cas.join(" / ") },
          // Fluorinated gases are placed on the EU market under the F-Gas Regulation.
          ...(safetyRow.fluorinated ? [{ label: t("specRegulation"), value: "(EU) 2024/573" }] : []),
        ]
      : []),
    { label: t("specDocs"), value: sdsFile ? t("specDocsValue") : t("specDocsOnRequest") },
    { label: t("specSku"), value: product.sku },
    { label: t("specCategory"), value: tCat(categoryKey) },
    { label: t("specAvailability"), value: t(stock.key, { days: leadTimeOf(product) }) },
  ];

  // Handling & transport follows THIS product's safety class (it used to
  // say "A2L" on every page, A1 gases included). Refrigerants: the ASHRAE 34
  // class and its ADR class (A1 → 2.2 non-flammable gas; A2L, A3 → 2.1
  // flammable gas). No class: equipment, or an empty recovery cylinder.
  const handling = (() => {
    const cls = product.gwpClass;
    if (cls === "A1") return { key: "A1", body: "noteBody_A1", chip: "A1 · ADR 2.2" } as const;
    if (cls === "A2L") return { key: "A2L", body: "noteBody_A2L", chip: "A2L · ADR 2.1" } as const;
    if (cls === "A3") return { key: "A3", body: "noteBody_A3", chip: "A3 · ADR 2.1" } as const;
    if (product.category === "recovery") return { key: "recovery", body: "noteBody_recovery", chip: null } as const;
    return { key: "equipment", body: "noteBody_equipment", chip: null } as const;
  })();

  const onStageMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (has3dModel) return; // OrbitControls owns interaction there
    const r = e.currentTarget.getBoundingClientRect();
    setTilt({ x: (e.clientX - r.left) / r.width - 0.5, y: (e.clientY - r.top) / r.height - 0.5 });
  };

  const requestQuote = () => openQuoteRequest(product, shownQty);

  const addToCart = () => {
    // Only from the shelf: an on-order size shows "Request quote" instead.
    // This guard covers a stale render between a CRM push and the next fetch.
    if (!isAvailable || !priced) return;
    addItem(
      {
        sku: product.sku,
        name: product.name,
        variant: product.weightLabel,
        pricePerKg: unitPerKg,
        weightKg: product.weightKg,
        deposit: product.cylinderDeposit,
      },
      shownQty
    );
    setAdded(true);
    setTimeout(() => setAdded(false), 1800);
  };

  const runAi = () => {
    const system = aiQuery.trim();
    if (!system || aiPending) return;
    setAiResult(null);
    startAi(async () => {
      const result = await checkCompatibility({ sku: product.sku, system, locale });
      if (!result.ok) {
        toast.error(tProducts("aiError"));
        return;
      }
      setAiResult(result);
    });
  };

  const verdictStyles =
    aiResult?.verdict === "compatible"
      ? { box: "border-[rgba(16,185,129,.24)] bg-[rgba(16,185,129,.09)]", text: "text-[#047857] dark:text-[#34d399]", label: t("aiCompatible") }
      : aiResult?.verdict === "incompatible"
        ? { box: "border-[rgba(239,68,68,.26)] bg-[rgba(239,68,68,.09)]", text: "text-red-600 dark:text-red-400", label: t("aiIncompatible") }
        : { box: "border-[rgba(245,158,11,.26)] bg-[rgba(245,158,11,.09)]", text: "text-[#a34a08] dark:text-[#fbbf24]", label: t("aiUnknown") };

  return (
    <div className="flex-1 bg-canvas">
      {/* One product page at every width (the separate phone PDP is gone):
          the desktop Header above md, the phone app bar below it. Phones get a
          shorter stage so price, quantity and "add to cart" sit near the fold. */}
      <div className="hidden md:contents">
        <Header onSignInClick={() => setIsAuthModalOpen(true)} />
      </div>
      <MobileTopBar />
      <div>

      <div className="relative overflow-x-clip">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[1000px] overflow-hidden [mask-image:linear-gradient(to_bottom,#000_0%,#000_44%,transparent_100%)] [-webkit-mask-image:linear-gradient(to_bottom,#000_0%,#000_44%,transparent_100%)]">
          <div className="absolute -top-[280px] left-[-10%] h-[820px] w-[820px] rounded-full bg-[radial-gradient(circle,var(--orb-blue),rgba(37,99,235,0)_66%)] opacity-[.28] blur-[120px] [animation:hc-float_28s_ease-in-out_infinite]" />
          <div className="absolute -top-[180px] right-[-6%] h-[680px] w-[680px] rounded-full bg-[radial-gradient(circle,var(--orb-violet),rgba(124,58,237,0)_66%)] opacity-[.26] blur-[120px] [animation:hc-float_36s_ease-in-out_infinite_reverse]" />
        </div>

        {/* Visible from the first paint. It used to mount with opacity 0 and
            glide in: framer-motion writes that initial style into the server
            HTML, so the price and "Add to cart" stayed invisible until the JS
            had hydrated — the largest paint waited on the bundle. */}
        <main
          className="relative mx-auto max-w-[1320px] px-4 pb-16 pt-2 sm:px-8 sm:pb-[120px] sm:pt-6 max-md:pt-1.5"
        >
          {/* Phones: one compact text link instead of a 36 px pill — the price and the CTA need the room. */}
          <Link href="/products" className="inline-flex min-h-11 items-center gap-1 text-[12.5px] font-medium text-slate-500 md:hidden dark:text-slate-400" data-pdp-back>
            <ArrowLeft size={13} strokeWidth={2.2} />
            {t("backToCatalog")}
          </Link>
          {/* breadcrumb */}
          <div className="mb-5 flex items-center gap-[9px] text-xs text-slate-500 max-md:hidden dark:text-ink-muted">
            <Link href="/products" className="hover:text-blue-700 dark:hover:text-blue-400">
              {t("crumbRoot")}
            </Link>
            <span>/</span>
            <Link
              href={{ pathname: "/products", query: { category: product.category } }}
              className="hover:text-blue-700 dark:hover:text-blue-400"
            >
              {tCat(categoryKey)}
            </Link>
            <span>/</span>
            <span className="font-semibold text-slate-900 dark:text-slate-50">{keepUnits(product.name)}</span>
          </div>

          {/* ── hero: 3D stage + purchase card ── */}
          {/* Phones (< md): a 190 px stage (130 px on short screens like the
              iPhone SE), then the card. At 390×844 the title, price, two light
              delivery lines, the sizes, "Add to cart" and the quote / WhatsApp
              row all land above the dock; the details follow below them.
              Desktop at 1440×900: everything down to the volume line does.
              Desktop: the stage is capped to the viewport and stays pinned
              while the card beside it scrolls, so the cylinder is never cut off
              by the fold. */}
          <div className="grid items-stretch gap-5 max-md:gap-2.5 lg:grid-cols-[1.08fr_.92fr]">
            <div
              onMouseMove={onStageMove}
              onMouseLeave={() => setTilt({ x: 0, y: 0 })}
              data-stage
              className="relative flex min-h-[420px] cursor-grab items-center justify-center overflow-hidden rounded-[30px] border border-transparent bg-[#0b1020] shadow-[0_46px_96px_-50px_rgba(2,4,10,.8)] [perspective:1200px] max-md:h-[190px] max-md:min-h-0 max-md:rounded-[22px] max-md:[@media(max-height:720px)]:h-[130px] lg:sticky lg:top-24 lg:h-[min(640px,calc(100dvh-140px))] lg:min-h-0 lg:self-start dark:border-white/[.08] dark:bg-[#0b0d12]"
            >
              {/* breathing ambient light in the product's own colour */}
              <div
                className="pointer-events-none absolute left-1/2 top-1/2 h-[620px] w-[620px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[90px] [animation:hc-breathe_6s_ease-in-out_infinite] max-md:h-[320px] max-md:w-[320px]"
                style={{
                  background: `radial-gradient(circle,${brand.glow},${brand.glow2}33,transparent 68%)`,
                  translate: `${tilt.x * -34}px ${tilt.y * -26}px`,
                }}
              />
              <div className="pointer-events-none absolute inset-0 opacity-50 [background-image:linear-gradient(rgba(255,255,255,.05)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.05)_1px,transparent_1px)] [background-size:46px_46px] [mask-image:radial-gradient(circle_at_50%_50%,#000_30%,transparent_72%)] [-webkit-mask-image:radial-gradient(circle_at_50%_50%,#000_30%,transparent_72%)]" />

              {/* The real cylinder, orbiting under studio light. Products
                  with no model of their own (equipment, services) — and any
                  model that fails to load — get the stylized poster instead,
                  which is what `poster` carries. */}
              {stillSrc && (
                <span className="pointer-events-none absolute inset-0 grid place-items-center" data-stage-still aria-hidden>
                  {/* The viewer frames the model at ~3/4 of the stage height; the still is cropped tighter, so it is sized to match. */}
                  <span className="relative aspect-square h-[76%]">
                    <Image src={stillSrc} alt="" fill sizes="(max-width: 767px) 160px, 480px" loading="eager" fetchPriority="high" className="object-contain" />
                  </span>
                </span>
              )}
              <ProductModelViewer
                name={product.name}
                sku={product.sku}
                modelPath={modelPath}
                preloadPaths={variantModelPaths}
                badgeLabel={t("stageTag")}
                // Phones: the dot and "3D" are enough; the full hint stays for screen readers.
                badgeShort="3D"
                badgeClassName="bottom-[18px] left-5 max-md:bottom-3 max-md:left-3 max-md:border-white/10 max-md:bg-white/[.06] max-md:py-1 max-md:pr-2.5 max-md:text-[10px] max-md:font-medium max-md:text-white/65 max-md:shadow-none"
                className="absolute inset-0"
                // With a still on stage (above) the viewer needs no poster of its own;
                // the stylized cylinder stays for products that have no render.
                poster={stillSrc ? null : (
                  <div
                    className="absolute inset-0 grid place-items-center [transform-style:preserve-3d]"
                    style={{ transform: `rotateY(${tilt.x * 22}deg) rotateX(${tilt.y * -14}deg)` }}
                  >
                    <div className="relative flex flex-col items-center [animation:hc-bob_7s_ease-in-out_infinite] [transform-style:preserve-3d] max-md:scale-[.55]">
                      <div className="relative h-[280px] w-[150px] rounded-t-[120px] rounded-b-[26px] border border-white/[.22] bg-[linear-gradient(112deg,rgba(255,255,255,.2),rgba(255,255,255,.05)_42%,rgba(255,255,255,.14))] shadow-[inset_0_0_44px_rgba(255,255,255,.14)] [animation:hc-sway_14s_ease-in-out_infinite] [transform-style:preserve-3d] lg:h-[350px] lg:w-[190px]"
                        style={{ boxShadow: `inset 0 0 44px rgba(255,255,255,.14), 0 0 70px -14px ${brand.glow}88` }}
                      >
                        <div className="pointer-events-none absolute left-[14%] top-[8%] h-[78%] w-[16%] rounded-full bg-[linear-gradient(180deg,rgba(255,255,255,.55),rgba(255,255,255,.05))] blur-[7px] [animation:hc-sheen_9s_ease-in-out_infinite]" />
                        <div className="absolute -top-4 left-1/2 h-[26px] w-[62px] -translate-x-1/2 rounded-[10px] border border-white/[.24] bg-[linear-gradient(180deg,rgba(255,255,255,.34),rgba(255,255,255,.12))]" />
                        <div className="absolute -top-[34px] left-1/2 h-[22px] w-[22px] -translate-x-1/2 rounded-md bg-[linear-gradient(180deg,rgba(255,255,255,.5),rgba(255,255,255,.2))]" />
                        <div className="absolute left-1/2 top-[44%] w-[122px] -translate-x-1/2 rounded-xl border border-white/[.18] bg-[rgba(10,12,18,.5)] px-3 py-[11px] text-center text-white backdrop-blur-[6px]">
                          <span className="block text-[9px] tracking-[.14em] opacity-70">MY ENERGY</span>
                          <span className="mt-[3px] block text-[15px] font-semibold tracking-[-.02em]">{product.type}</span>
                        </div>
                      </div>
                      <div className="mt-[30px] h-[26px] w-[170px] rounded-full bg-[rgba(2,4,10,.6)] blur-[18px] lg:w-[220px]" />
                    </div>
                  </div>
                )}
              />

              {/* Safety class · GWP, quiet in the corner opposite the viewer's "3D" badge. */}
              {product.gwpClass && product.gwpClass !== "n/a" && (
                <span className="pointer-events-none absolute bottom-[18px] right-5 z-20 rounded-full border border-white/15 bg-white/[.08] px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[.06em] text-white/75 backdrop-blur-md max-md:bottom-3 max-md:right-3 max-md:border-white/10 max-md:bg-white/[.06] max-md:text-[10px] max-md:font-medium max-md:text-white/65" data-stage-safety>
                  {product.gwpClass}{product.gwp !== null ? ` · GWP ${format.number(product.gwp)}` : ""}
                </span>
              )}
            </div>

            {/* purchase card */}
            <div className="flex min-w-0">
              <div className="relative w-full overflow-hidden rounded-[30px] border border-slate-900/[.07] bg-white/70 p-[26px] shadow-[0_26px_60px_-46px_rgba(2,4,10,.5)] backdrop-blur-xl backdrop-saturate-150 max-md:rounded-[22px] max-md:p-4 max-md:pt-3 dark:border-white/5 dark:bg-surface/60">
                <div
                  className="pointer-events-none absolute -top-[42%] right-[-22%] h-[380px] w-[380px] rounded-full opacity-[.16] blur-[80px]"
                  style={{ background: `radial-gradient(circle,${brand.glow},transparent 68%)` }}
                />

                <div className="relative">
                  {/* One scannable row: SKU and stock on the left, the heart on the right; the title under it. */}
                  <div className="flex items-center justify-between gap-3" data-pdp-actions>
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="font-mono text-[11px] tracking-[.04em] text-slate-500 max-md:order-2 max-md:font-sans max-md:text-[12px] dark:text-ink-muted" data-pdp-sku>{product.sku}</span>
                      <span className={`inline-flex items-center gap-[6px] whitespace-nowrap rounded-full border py-[3px] pl-2 pr-2.5 text-[11px] font-semibold ${stock.cls}`} data-pdp-stock={stockKey}>
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: stock.dot, boxShadow: `0 0 8px 1px ${stock.dot}` }} />
                        {t(stock.key, { days: leadTimeOf(product) })}
                      </span>
                    </div>
                    {/* Saves the selected size: switching size switches which row the heart reflects. */}
                    <FavoriteButton productId={product.id} productName={`${product.name} · ${packOf(product)}`} size="md" className="max-md:h-11 max-md:w-11" />
                  </div>
                  {/* "Kältemittel R-134a 12 kg": the search term the ads buy, with the
                      generic word set small so the mark and size stay the headline. */}
                  <h1 className="m-0 mt-2 text-balance text-[31px] font-semibold leading-[1.08] tracking-[-.045em] max-md:mt-2 max-md:text-[25px]" data-pdp-h1>
                    <span className="text-[17px] font-medium tracking-[-.02em] text-slate-500 max-md:text-[15px] dark:text-ink-muted">{t("h1Kind")}</span>{" "}
                    {keepUnits(product.name)} <span className="whitespace-nowrap">{sizeText}</span>
                  </h1>

                  {/* On phones, and for on-the-shelf sizes, it follows the ordering facts instead: price and CTA come first. */}
                  {!quotesFreight && (
                    <p className="m-0 mt-3 text-[13.5px] leading-[1.6] text-slate-600 max-md:hidden dark:text-ink-muted">
                      {t(`blurb_${product.category}`)}
                    </p>
                  )}

                  {/* Price, one row: the cylinder (net of VAT) and, for gas, its €/kg. */}
                  <div className={`${quotesFreight ? "mt-4" : "mt-5"} max-md:mt-3 max-md:[@media(max-height:720px)]:mt-1.5`} data-pdp-price-panel>
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span
                        data-cylinder-price
                        className={`whitespace-nowrap font-semibold leading-none tracking-[-.05em] tabular-nums ${priced ? "text-[36px] max-md:text-[30px]" : "text-[24px]"}`}
                      >
                        {priced ? eur(unitPrice) : tProducts("priceOnRequest")}
                      </span>
                      {priced && !product.taxInclusive && <span className="whitespace-nowrap text-[12.5px] font-medium text-slate-500 dark:text-ink-muted">{tProducts("exVatShort")}</span>}
                      {priced && product.pricedPerKg && (
                        <span className="whitespace-nowrap text-[13px] font-semibold tabular-nums text-slate-600 max-md:font-normal max-md:text-slate-500 dark:text-slate-300 dark:max-md:text-ink-muted" data-per-kg>
                          <span className="max-md:hidden">· </span>
                          {tProducts("cardPerKg", { amount: eur(unitPerKg) })}
                          {product.taxInclusive && <span className="md:hidden"> · {tShip("noVat")}</span>}
                        </span>
                      )}
                    </div>
                    {/* Pack size: already in the title and the selected size when the value strip follows. */}
                    <div className={`mt-1.5 flex flex-wrap gap-x-1.5 text-[12px] leading-[1.45] text-slate-500 dark:text-ink-muted ${quotesFreight ? "sr-only" : ""}`}>
                      <span className="whitespace-nowrap" data-pack-label>{packOf(product)}</span>
                      {product.cylinderDeposit > 0 && !product.taxInclusive && (
                        <span className="whitespace-nowrap text-emerald-700 tabular-nums dark:text-emerald-400" data-pdp-deposit>
                          · {tProducts("depositLine", { amount: eur(product.cylinderDeposit) })}
                        </span>
                      )}
                    </div>
                    {/* Tax-inclusive price (lib/cart): the same final cylinder price for every buyer, sold without VAT; the line names the refundable deposit (so the deposit pill above is skipped) and ADR at carrier rates. */}
                    {priced && product.taxInclusive && (
                      <p className={`m-0 mt-1.5 text-[13px] font-semibold leading-[1.45] text-emerald-800 dark:text-emerald-300 ${quotesFreight ? "max-md:hidden" : ""}`} data-price-all-in>
                        {tProducts("finalPriceLine")}
                      </p>
                    )}
                    {/* Phones get the one-line label (the sentence wraps and pushes "Request quote" under the fold on an iPhone SE). */}
                    {product.priceEstimated && (
                      <p className="m-0 mt-1.5 text-[11.5px] leading-[1.45] text-amber-700 max-md:mt-1 max-md:leading-[1.3] dark:text-amber-300" data-price-estimated>
                        <span className="max-md:hidden">{t("priceEstimatedNote")}</span>
                        <span className="md:hidden">{tProducts("priceEstimated")}</span>
                      </p>
                    )}
                  </div>

                  {quotesFreight && (
                    <>
                      <PdpMobileSummary deposit={deposit} />
                      <PdpValueStrip deposit={deposit} />
                    </>
                  )}

                  {variants.length > 1 && (
                    <div className="mt-4 max-md:mt-5 max-md:[@media(max-height:720px)]:mt-3" data-size-selector>
                      {/* Phones: no heading — the chips speak for themselves and the CTA keeps the room. */}
                      <div className="mb-2 text-[10.5px] font-semibold tracking-[.08em] text-slate-500 max-md:sr-only dark:text-ink-muted">{t("sizeHeading")}</div>
                      {/* Phones: up to three sizes fill the row; more become a rail of the same
                          third-width cards that snaps, so no card is ever cut at the edge. */}
                      <div
                        ref={chipsRef}
                        onScroll={sizeRail ? (e) => { const row = e.currentTarget; setRailAt(Math.round((row.scrollLeft / (row.clientWidth + 8)) * 3)); } : undefined}
                        className={`grid gap-2 md:grid-cols-2 lg:grid-cols-3 ${
                          sizeRail
                            ? "max-md:auto-cols-[calc((100%-16px)/3)] max-md:grid-flow-col max-md:snap-x max-md:snap-mandatory max-md:overflow-x-auto max-md:overscroll-x-contain max-md:[scrollbar-width:none] max-md:[&::-webkit-scrollbar]:hidden"
                            : variants.length === 3
                              ? "max-md:grid-cols-3"
                              : "max-md:grid-cols-2"
                        }`}
                      >
                        {variants.map((v) => {
                          const on = v.id === product.id;
                          const vKey = isPurchasable(v) ? "in" : isQuoteOnly(v) ? "order" : "out";
                          return (
                            <motion.button
                              key={v.id}
                              type="button"
                              whileTap={{ scale: 0.97 }}
                              onClick={() => selectSize(v.id)}
                              aria-pressed={on}
                              data-size={v.sku}
                              // Selected = a blue ring on the same surface, so the price and
                              // the availability line keep their own colours.
                              className={`flex min-w-0 flex-col gap-0.5 rounded-[15px] border px-3 py-2.5 text-left transition-colors max-md:relative max-md:snap-start max-md:rounded-[14px] max-md:[@media(max-height:720px)]:py-1.5 ${
                                on
                                  ? "border-blue-700 bg-blue-700/[.06] ring-1 ring-blue-700 max-md:ring-inset dark:border-blue-400 dark:bg-blue-500/[.12] dark:ring-blue-400"
                                  : "border-slate-900/[.08] bg-white/70 hover:border-slate-900/[.2] dark:border-hairline dark:bg-surface-3 dark:hover:border-white/[.2]"
                              }`}
                            >
                              <span className="flex items-baseline justify-between gap-2">
                                <span className="min-w-0 whitespace-nowrap text-[13px] font-semibold leading-[1.3] tracking-[-.015em] text-slate-900 max-md:text-[15px] dark:text-slate-50">
                                  {/* Phones: the size alone ("12 kg"); the container is read out only. */}
                                  <span className="max-md:hidden">{packOf(v)}</span>
                                  <span className="md:hidden" aria-hidden>{packOf(v).split(" · ")[0]}</span>
                                  <span className="sr-only md:hidden">{packOf(v)}</span>
                                </span>
                                {on && <Check size={14} strokeWidth={2.6} className="flex-none self-center text-blue-700 dark:text-blue-400" aria-hidden />}
                              </span>
                              {/* Phones: a round price ("329 €"); availability is read out, and shown once the size is picked. */}
                              <span className="flex items-center">
                                <span className="whitespace-nowrap text-[13px] font-semibold tabular-nums text-slate-700 max-md:hidden dark:text-slate-200">
                                  {v.pricePerKg > 0 ? eur(v.cylinderPrice) : tProducts("priceOnRequest")}
                                </span>
                                <span className="whitespace-nowrap text-[13px] tabular-nums text-slate-500 md:hidden dark:text-ink-muted">
                                  {v.pricePerKg > 0 ? waPrice(v.cylinderPrice) : t("onRequestShort")}
                                </span>
                                <span className="sr-only md:hidden">{t(STOCK_BADGE[vKey].key, { days: leadTimeOf(v) })}</span>
                              </span>
                              <span className="flex items-start gap-1.5 text-[11px] leading-[1.25] text-slate-500 max-md:hidden dark:text-ink-muted">
                                <span aria-hidden className="mt-1 h-1.5 w-1.5 flex-none rounded-full" style={{ background: STOCK_BADGE[vKey].dot }} />
                                <span className="min-w-0 text-balance">{t(STOCK_BADGE[vKey].key, { days: leadTimeOf(v) })}</span>
                              </span>
                            </motion.button>
                          );
                        })}
                      </div>
                      {sizeRail && (
                        <div className="mt-2 flex justify-center gap-1.5 md:hidden" aria-hidden data-size-dots>
                          {variants.map((v, i) => (
                            <span key={v.id} className={`h-1 rounded-full transition-all ${i >= railAt && i < railAt + 3 ? "w-3 bg-slate-400 dark:bg-slate-400" : "w-1 bg-slate-300 dark:bg-slate-600"}`} />
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {isAvailable || quoteOnly ? (
                    <div ref={actionRef} className="mt-4 max-md:mt-[18px] max-md:[@media(max-height:720px)]:mt-3" data-pdp-buy={isAvailable ? "cart" : "quote"}>
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-[52px] flex-none items-center gap-0.5 rounded-2xl border border-slate-900/[.07] bg-slate-100 px-1 max-md:h-12 max-md:px-0.5 dark:border-hairline dark:bg-surface-3">
                          <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label={t("qtyDec")} className="flex h-11 w-10 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-900/[.05] max-md:h-11 max-md:w-11 dark:text-ink-muted dark:hover:bg-white/10">
                            <Minus size={15} strokeWidth={2} />
                          </button>
                          <input
                            value={shownQty}
                            onChange={(e) => setQty(Math.min(maxQty, Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1)))}
                            inputMode="numeric"
                            aria-label={t("qtyLabel")}
                            data-pdp-qty
                            className="w-[34px] bg-transparent text-center text-[15px] max-md:h-11 max-md:text-[16px] font-semibold tabular-nums focus:outline-none"
                          />
                          <button type="button" onClick={() => setQty((q) => Math.min(maxQty, q + 1))} disabled={shownQty >= maxQty} aria-label={t("qtyInc")} className="flex h-11 w-10 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-900/[.05] max-md:h-11 max-md:w-11 dark:text-ink-muted dark:hover:bg-white/10">
                            <Plus size={15} strokeWidth={2} />
                          </button>
                        </div>
                        {isAvailable ? (
                          <AddToCartButton added={added} onClick={addToCart} label={tHome("addToCart")} addedLabel={t("addedToCart")} className="h-[52px] max-md:h-12 max-md:[@media(max-height:720px)]:h-11" />
                        ) : (
                          <RequestQuoteButton onClick={requestQuote} label={tProducts("requestQuote")} className="h-[52px] max-md:h-12 max-md:[@media(max-height:720px)]:h-11" />
                        )}
                      </div>
                      {/* Common B2B order sizes, one tap each (from md up; phones keep the stepper alone). */}
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 max-md:hidden" role="group" aria-label={t("qtyQuick")} data-pdp-qty-quick>
                        {QUICK_QTY.map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setQty(n)}
                            disabled={n > maxQty}
                            aria-pressed={shownQty === n}
                            className={`h-7 min-w-[40px] rounded-full border px-2.5 text-[12px] font-semibold tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                              shownQty === n
                                ? "border-blue-700 bg-blue-700/[.08] text-blue-800 dark:border-blue-400 dark:text-blue-300"
                                : "border-slate-900/[.1] text-slate-600 hover:border-slate-900/[.25] dark:border-white/[.12] dark:text-slate-300"
                            }`}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                      <div className={`mt-2.5 grid gap-2 max-md:mt-3 max-md:gap-2.5 ${quotesFreight && waHref ? "grid-cols-2" : ""}`}>
                        {quotesFreight && (
                          <ShippingQuoteButton
                            lines={quoteLines}
                            source="pdp"
                            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-blue-700/35 bg-white/60 px-3 py-1.5 text-left text-[13.5px] font-semibold max-md:gap-1.5 max-md:whitespace-nowrap max-md:border-slate-900/[.12] max-md:px-1.5 max-md:text-slate-800 dark:max-md:border-white/[.14] dark:max-md:text-slate-100 leading-[1.2] text-blue-800 transition-colors hover:border-blue-700/60 hover:bg-blue-700/[.06] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 max-md:text-[14px] max-md:font-medium dark:border-blue-400/35 dark:bg-transparent dark:text-blue-300 dark:hover:bg-blue-400/[.08]"
                          >
                            <Truck size={17} strokeWidth={2.2} className="flex-none max-[379px]:hidden" aria-hidden />
                            <span className="min-w-0 text-balance max-md:hidden">{tShip("cta")}</span>
                            <span className="md:hidden">{tShip("ctaShort")}</span>
                          </ShippingQuoteButton>
                        )}
                        {waHref && (
                          <div data-contact-location="pdp">
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              data-pdp-whatsapp
                              className="flex h-full min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-[#128C4B]/35 bg-white/60 px-3 py-1.5 text-[13.5px] font-semibold max-md:gap-1.5 max-md:whitespace-nowrap max-md:border-[#128C4B]/25 max-md:bg-[#128C4B]/[.07] max-md:px-1.5 leading-[1.2] text-[#0d7a3e] transition-colors hover:border-[#128C4B]/60 hover:bg-[#128C4B]/[.06] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-500/30 max-md:text-[14px] max-md:font-medium dark:border-emerald-400/30 dark:bg-transparent dark:text-emerald-300 dark:hover:bg-emerald-400/[.08]"
                            >
                              <MessageCircle size={17} strokeWidth={2.2} className="flex-none" />
                              <span className={`min-w-0 text-balance ${quotesFreight ? "max-md:hidden" : ""}`}>{quotesFreight ? tShip("whatsappShort") : t("waOrder")}</span>
                              {quotesFreight && <span className="md:hidden">WhatsApp</span>}
                            </a>
                          </div>
                        )}
                      </div>
                      {quotesFreight && (
                        <ShippingQuoteButton
                          lines={quoteLines}
                          source="pdp_volume"
                          minQty={3}
                          className="mt-1.5 flex min-h-10 w-full items-center gap-2 text-left text-[12.5px] max-md:hidden leading-[1.35] text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                        >
                          <Boxes size={15} strokeWidth={2} className="flex-none text-blue-700 dark:text-blue-400" aria-hidden />
                          <span className="min-w-0">
                            {tShip("volumeQuestion")} <span className="font-semibold text-blue-700 underline underline-offset-2 dark:text-blue-400">{tShip("volumeCta")}</span>
                          </span>
                        </ShippingQuoteButton>
                      )}
                      {/* Not on the shelf: say what a quote request leads to, and keep the waitlist one tap away. */}
                      {quoteOnly && (
                        <div className="mt-2.5 rounded-[12px] border border-sky-500/25 bg-sky-500/[.07] px-3 py-2 text-[12px] leading-[1.45] text-sky-900 dark:text-sky-200" data-pdp-on-order>
                          {t("onOrderHint", { days: leadTimeOf(product) })}{" "}
                          <button type="button" onClick={() => setNotifyOpen(true)} data-pdp-notify className="inline-flex max-sm:min-h-11 items-center gap-1 font-semibold underline decoration-sky-700/40 underline-offset-2 hover:decoration-sky-700 dark:decoration-sky-300/40">
                            <BellRing size={12} strokeWidth={2.2} />
                            {tProducts("notifyModalTitle")}
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    /* No price: nothing to put in a cart — the waitlist / request block instead. */
                    <StockNotifyBlock productId={product.id} className="mt-[22px]" />
                  )}

                  {/* Phones: how it works and the volume question, under the buttons and out of their way. */}
                  {quotesFreight && (
                    <>
                      <PdpMobileTrust deposit={deposit} />
                      <ShippingQuoteButton lines={quoteLines} source="pdp_volume" minQty={3} className="mt-4 flex min-h-11 w-full items-center gap-3.5 text-left text-[13.5px] font-medium text-blue-700 md:hidden dark:text-blue-400">
                        <Boxes size={19} strokeWidth={1.8} className="flex-none" aria-hidden />
                        <span className="min-w-0 truncate underline underline-offset-2">{tShip("volumeShort")}</span>
                      </ShippingQuoteButton>
                    </>
                  )}

                  {/* Ordering facts (see `facts`). Where fewer than two hold, the older
                      VAT / ADR / documents strip below stands in. */}
                  {facts.length >= 2 ? (
                    <ul aria-label={t("factsLabel")} className="m-0 mt-4 grid list-none grid-cols-2 gap-x-3 gap-y-2.5 border-t border-slate-900/[.07] p-0 pt-3.5 max-md:mt-5 max-md:grid-cols-1 max-md:gap-y-4 max-md:pt-6 dark:border-hairline" data-pdp-facts>
                      {facts.map(({ key, title, detail, icon: Icon }) => (
                        <li key={key} className="flex min-w-0 items-start gap-2 max-md:gap-[9px]" data-pdp-fact={key}>
                          <span className="mt-px flex h-6 w-6 flex-none items-center justify-center rounded-lg bg-blue-700/[.07] dark:bg-blue-400/[.12]">
                            <Icon size={13} strokeWidth={2.2} className="text-blue-700 dark:text-blue-400" />
                          </span>
                          <span className="min-w-0 text-[11.5px] leading-[1.3] max-md:text-[13px] max-md:leading-[1.45]">
                            <span className="block font-semibold text-slate-800 dark:text-slate-100">{keepTerms(title)}</span>
                            {detail && <span className="block text-slate-500 dark:text-ink-muted">{keepTerms(detail)}</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    /* B2B trust strip — each a claim the platform backs: the VAT invoice every order gets,
                        ADR freight on every gas shipment, and this product's own documents. */
                    <ul className="m-0 mt-4 grid list-none grid-cols-3 gap-1.5 border-t border-slate-900/[.07] p-0 pt-3.5 dark:border-hairline" data-pdp-trust>
                      {[
                        { label: product.taxInclusive ? t("trustVatZero") : t("trustVat"), icon: Receipt },
                        { label: t("trustAdr"), icon: Truck },
                        { label: t("trustDocsOnRequest"), icon: FileText },
                      ].map(({ label, icon: Icon }) => (
                        <li key={label} className="flex min-w-0 items-center gap-1.5 text-[11.5px] font-medium leading-[1.25] text-slate-600 max-md:flex-col max-md:text-center max-md:text-[11px] dark:text-ink-muted">
                          <span className="flex h-7 w-7 flex-none items-center justify-center rounded-lg bg-blue-700/[.07] dark:bg-blue-400/[.12]">
                            <Icon size={14} strokeWidth={2} className="text-blue-700 dark:text-blue-400" />
                          </span>
                          {label}
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className={`m-0 mt-3 text-[13px] leading-[1.5] text-slate-600 max-md:mt-5 dark:text-ink-muted ${quotesFreight ? "" : "md:hidden"}`}>{t(`blurb_${product.category}`)}</p>
                  <p className="m-0 mt-3 text-[11.5px] leading-[1.5] text-slate-500 dark:text-ink-muted" data-pdp-vat-note>
                    {product.taxInclusive ? t("priceVatNoteZero") : t("priceVatNote")}
                    {product.cylinderDeposit > 0 && <> {t("depositLabel")}: {t("depositNote")}.</>}{" "}
                    <Link href="/shipping" className="font-medium text-blue-700 underline-offset-2 hover:underline max-md:flex max-md:min-h-11 max-md:items-center max-md:text-[13px] dark:text-blue-400" data-shipping-terms-link>
                      {t("shippingTermsLink")}
                    </Link>
                  </p>

                  {/* Outside the availability branch on purpose: an admin must be
                      able to reach this on any product. ADMIN sessions only; the action re-checks. */}
                  <AdminRestockTest productId={product.id} />

                  {/* AI compatibility checker */}
                  <div
                    data-ai-checker
                    className={`mt-[22px] overflow-hidden rounded-[20px] border bg-slate-50/80 transition-colors duration-300 dark:bg-surface-3/60 ${
                      aiOpen ? "border-[rgba(96,165,250,.4)]" : "border-slate-900/[.07] dark:border-hairline"
                    }`}
                  >
                    <button type="button" onClick={() => setAiOpen((v) => !v)} aria-expanded={aiOpen} className="flex w-full items-center gap-3 p-[15px] text-left">
                      <motion.span
                        animate={aiPending ? { opacity: [1, 0.4, 1] } : { opacity: 1 }}
                        transition={aiPending ? { duration: 1.3, repeat: Infinity, ease: "easeInOut" } : undefined}
                        className="flex h-[38px] w-[38px] flex-none items-center justify-center rounded-[13px] bg-[linear-gradient(140deg,var(--glow-600),var(--glow-700))] shadow-[0_12px_24px_-12px_rgba(37,99,235,.7)]"
                      >
                        <Sparkles size={18} strokeWidth={2} className="text-white" />
                      </motion.span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] font-semibold tracking-[-.02em]">{t("aiTitle")}</span>
                        <span className="mt-[3px] block text-[11.5px] leading-[1.4] text-slate-500 dark:text-ink-muted">{t("aiSub")}</span>
                      </span>
                      <motion.span animate={{ rotate: aiOpen ? 180 : 0 }} transition={{ duration: 0.3 }} className="flex flex-none">
                        <ChevronDown size={15} strokeWidth={2} className="text-slate-400 dark:text-ink-muted" />
                      </motion.span>
                    </button>

                    <AnimatePresence>
                      {aiOpen && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                          className="overflow-hidden"
                        >
                          <div className="flex gap-2 px-3.5 pt-0">
                            <input
                              value={aiQuery}
                              onChange={(e) => setAiQuery(e.target.value)}
                              onKeyDown={(e) => e.key === "Enter" && runAi()}
                              placeholder={t("aiPlaceholder")}
                              className="h-11 min-w-0 flex-1 rounded-[14px] border border-slate-900/[.14] bg-white px-3.5 text-[13px] tracking-[-.01em] text-slate-900 focus:outline-none dark:border-hairline-strong dark:bg-white/[.04] dark:text-slate-50 dark:placeholder:text-slate-500"
                            />
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.95 }}
                              onClick={runAi}
                              aria-label={t("aiTitle")}
                              className="flex h-11 w-11 flex-none items-center justify-center rounded-[14px] bg-blue-700 shadow-[0_12px_24px_-12px_var(--glow-700)] transition-colors hover:bg-blue-800"
                            >
                              <Send size={16} strokeWidth={2} className="text-white" />
                            </motion.button>
                          </div>

                          {aiPending && (
                            <div className="flex items-center gap-1.5 px-[15px] pt-3.5">
                              {[0, 0.16, 0.32].map((d) => (
                                <span key={d} className="h-[5px] w-[5px] rounded-full bg-blue-700 dark:bg-blue-400" style={{ animation: `hc-dots 1.2s ease-in-out ${d}s infinite` }} />
                              ))}
                              <span className="ml-1 text-xs text-slate-500 dark:text-ink-muted">{t("aiChecking")}</span>
                            </div>
                          )}

                          <AnimatePresence>
                            {aiResult && (
                              <motion.div
                                initial={{ opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                                data-ai-answer
                                className={`mx-[15px] mt-3.5 rounded-2xl border p-[15px] ${verdictStyles.box}`}
                              >
                                <span className="mb-[9px] flex items-center gap-2">
                                  <ShieldCheck size={15} strokeWidth={2} className={verdictStyles.text} />
                                  <span className={`text-[12.5px] font-semibold tracking-[-.015em] ${verdictStyles.text}`}>
                                    {verdictStyles.label}
                                  </span>
                                </span>
                                <span className="block text-[12.5px] leading-[1.62] text-slate-600 dark:text-slate-300">
                                  {aiResult.summary}
                                </span>
                                {aiResult.checks.length > 0 && (
                                  <span className="mt-3 flex flex-wrap gap-[7px]">
                                    {aiResult.checks.map((chip) => (
                                      <span key={chip} className="inline-flex items-center rounded-full border border-slate-900/[.07] bg-white px-2.5 py-1 text-[10.5px] font-semibold text-slate-600 dark:border-hairline dark:bg-surface-3 dark:text-ink-muted">
                                        {chip}
                                      </span>
                                    ))}
                                  </span>
                                )}
                              </motion.div>
                            )}
                          </AnimatePresence>
                          <div className="pb-3.5" />
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                </div>
              </div>
            </div>
          </div>

          {/* ── bento: specs full width / docs 7 / handling 5 ── */}
          {/* Equal heights: the row stretches and each card is a column whose
              last element is pushed to the bottom, so no card leaves a hole. */}
          <div className="mt-[22px] grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12" data-pdp-bento>
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: 0.05 }}
              className="relative flex h-full flex-col overflow-hidden rounded-[28px] border border-slate-900/[.07] bg-white/70 p-[26px] backdrop-blur-xl backdrop-saturate-150 max-sm:rounded-[22px] max-sm:p-5 lg:col-span-12 dark:border-white/5 dark:bg-surface/60"
              data-pdp-section="specs"
            >
              <h2 className="m-0 mb-5 text-[12.5px] font-semibold tracking-[.09em] text-slate-500 dark:text-ink-muted">{t("specsTitle")}</h2>
              <dl className="m-0 grid flex-1 grid-cols-2 gap-[11px] sm:grid-cols-3 lg:auto-rows-fr lg:grid-cols-4" data-pdp-specs>
                {specs.map((spec) => (
                  <div key={spec.label} className="flex min-w-0 flex-col justify-center rounded-2xl border border-slate-900/[.07] bg-slate-100 px-4 py-[13px] dark:border-hairline dark:bg-surface-3">
                    <dt className="mb-[6px] text-[10px] font-medium tracking-[.07em] text-slate-500 dark:text-ink-muted">{spec.label}</dt>
                    {/* Wraps instead of truncating: "Балони з холодоагентом" is longer in most locales. */}
                    <dd className="m-0 text-[14.5px] font-semibold leading-[1.3] tracking-[-.025em] [overflow-wrap:anywhere]">{spec.value}</dd>
                  </div>
                ))}
              </dl>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: 0.12 }}
              className="relative flex h-full flex-col overflow-hidden rounded-[28px] border border-slate-900/[.07] bg-white/70 p-[26px] backdrop-blur-xl backdrop-saturate-150 max-sm:rounded-[22px] max-sm:p-5 lg:col-span-7 dark:border-white/5 dark:bg-surface/60"
              data-pdp-section="docs"
            >
              <h2 className="m-0 mb-5 text-[12.5px] font-semibold tracking-[.09em] text-slate-500 dark:text-ink-muted">{t("docsTitle")}</h2>
              <div className="flex flex-1 flex-col justify-between gap-2.5">
                {DOCS.map(({ id, nameKey, icon: Icon }) => {
                  const file = productDocument(id, product);
                  if (!file) {
                    // Nothing on file for this product: say so instead of
                    // offering a download that would 404.
                    return (
                      <div
                        key={id}
                        className="flex w-full items-center gap-3 rounded-[18px] border border-dashed border-slate-900/[.1] p-[13px] dark:border-hairline"
                        data-doc={id}
                        data-doc-available="false"
                      >
                        <span className="flex h-[38px] w-[38px] flex-none items-center justify-center rounded-[13px] border border-slate-900/[.07] bg-slate-100 dark:border-hairline dark:bg-surface-3">
                          <Icon size={17} strokeWidth={2} className="text-slate-400 dark:text-ink-muted" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-semibold tracking-[-.02em] text-slate-500 dark:text-ink-muted">{t(nameKey)}</span>
                          <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-ink-muted">{t("docOnRequest")}</span>
                        </span>
                      </div>
                    );
                  }
                  return (
                    <motion.div key={id} whileTap={{ scale: 0.97 }}>
                      {/* A plain <a>, not the i18n Link: Link would prefix the
                          locale and send /en/api/... to the page router. The
                          route redirects to the static file; `download` names
                          the saved copy. */}
                      <a
                        href={`/api/documents/${id}/${encodeURIComponent(product.sku)}`}
                        download={file.filename}
                        data-doc={id}
                        data-doc-available="true"
                        className="group flex w-full items-center gap-3 rounded-[18px] border border-slate-900/[.07] p-[13px] text-left transition-[background-color,border-color,box-shadow] duration-300 hover:border-[rgba(96,165,250,.34)] hover:bg-slate-100 hover:shadow-[0_0_22px_-8px_rgba(59,130,246,.6)] dark:border-hairline dark:hover:bg-surface-3"
                      >
                        <span className="flex h-[38px] w-[38px] flex-none items-center justify-center rounded-[13px] border border-slate-900/[.07] bg-slate-100 transition-colors group-hover:border-[rgba(37,99,235,.3)] group-hover:bg-blue-700/[.08] dark:border-hairline dark:bg-surface-3 dark:group-hover:bg-blue-600/[.18]">
                          <Icon size={17} strokeWidth={2} className="text-slate-600 transition-colors group-hover:text-blue-700 dark:text-ink-muted dark:group-hover:text-blue-400" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-semibold tracking-[-.02em]">{t(nameKey)}</span>
                          <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-ink-muted">PDF · {file.revision}</span>
                        </span>
                        <span className="flex h-[34px] w-[34px] flex-none items-center justify-center rounded-[11px] transition-[background-color,box-shadow] duration-300 group-hover:bg-blue-700 group-hover:shadow-[0_12px_24px_-12px_var(--glow-700)]">
                          <Download size={15} strokeWidth={2} className="text-slate-400 transition-colors group-hover:text-white dark:text-ink-muted" />
                        </span>
                      </a>
                    </motion.div>
                  );
                })}
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: 0.19 }}
              className="relative flex h-full flex-col overflow-hidden rounded-[28px] bg-[#0b1020] p-[26px] shadow-[0_40px_80px_-46px_rgba(11,16,32,.9)] max-sm:rounded-[22px] max-sm:p-5 lg:col-span-5"
              data-pdp-section="handling"
              data-handling={handling.key}
            >
              <div
                className="pointer-events-none absolute -bottom-[40%] left-[-24%] h-[360px] w-[360px] rounded-full opacity-60 blur-[80px]"
                style={{ background: `radial-gradient(circle,${brand.glow},transparent 68%)` }}
              />
              <div className="relative flex flex-1 flex-col">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex h-[46px] w-[46px] flex-none items-center justify-center rounded-[15px] border border-white/[.18] bg-white/10">
                    <ShieldCheck size={20} strokeWidth={2} className="text-white" />
                  </span>
                  {/* The class this text is about, so the card can't silently describe another gas. */}
                  {handling.chip && (
                    <span className="whitespace-nowrap rounded-full border border-white/[.2] bg-white/[.08] px-2.5 py-1 text-[11px] font-semibold tracking-[.02em] text-white" data-handling-chip>
                      {handling.chip}
                    </span>
                  )}
                </div>
                <h2 className="m-0 mt-[18px] text-[19px] font-semibold tracking-[-.035em] text-white">{t("noteTitle")}</h2>
                <p className="m-0 mt-3 text-[13px] leading-[1.66] text-white/[.78]" data-handling-body>{t(handling.body)}</p>
                <Link href="/compliance/sds" className="mt-auto inline-flex items-end pt-[18px] max-md:min-h-11 text-[12.5px] font-semibold text-white hover:text-blue-300">
                  {t("noteLink")}
                </Link>
              </div>
            </motion.div>
          </div>

          {/* ── FAQ: the questions that stall a B2B order (ADR, deposit, VAT,
              F-Gas, dispatch, documents). Built by lib/pdpContent — the route
              renders the same items as FAQPage JSON-LD, so the two can't drift.
              Native <details>: works without JS and every answer is in the HTML. ── */}
          <section className="mt-[22px] rounded-[28px] border border-slate-900/[.07] bg-white/70 p-[26px] backdrop-blur-xl backdrop-saturate-150 max-sm:rounded-[22px] max-sm:p-5 dark:border-white/5 dark:bg-surface/60" data-pdp-faq aria-labelledby="pdp-faq-title">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-5 gap-y-2">
              <h2 id="pdp-faq-title" className="m-0 text-[19px] font-semibold tracking-[-.035em]">{t("faqTitle")}</h2>
              <Link href="/shipping" className="text-[12.5px] font-semibold text-blue-700 hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center dark:text-blue-400" data-pdp-faq-more>
                {t("faqMore")} →
              </Link>
            </div>
            <div className="divide-y divide-slate-900/[.07] border-t border-slate-900/[.07] dark:divide-hairline dark:border-hairline">
              {faq.map((item) => (
                <details key={item.id} className="group" data-faq={item.id}>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[14.5px] font-semibold leading-[1.35] tracking-[-.02em] [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0">{item.q}</span>
                    <ChevronDown size={16} strokeWidth={2} className="flex-none text-slate-400 transition-transform duration-200 group-open:rotate-180 dark:text-ink-muted" aria-hidden />
                  </summary>
                  <p className="m-0 max-w-[78ch] whitespace-pre-line pb-4 text-[13.5px] leading-[1.65] text-slate-600 dark:text-slate-300">{item.a}</p>
                </details>
              ))}
            </div>
          </section>

          {/* ── frequently bought together rail ── */}
          <div className="mt-16">
            <div className="mb-5 flex items-baseline justify-between gap-5">
              <h2 className="m-0 text-[12.5px] tracking-[.09em] text-slate-500 dark:text-ink-muted">{t("fbtTitle")}</h2>
              <div className="flex items-center gap-2">
                {[
                  { dir: -1, Icon: ChevronLeft, label: t("railPrev") },
                  { dir: 1, Icon: ChevronRight, label: t("railNext") },
                ].map(({ dir, Icon, label }) => (
                  <button
                    key={dir}
                    type="button"
                    aria-label={label}
                    onClick={() => railRef.current?.scrollBy({ left: dir * 320, behavior: "smooth" })}
                    className="flex h-9 w-9 flex-none items-center justify-center rounded-xl border max-md:h-11 max-md:w-11 border-slate-900/[.14] text-slate-600 transition-colors hover:bg-slate-900/[.05] dark:border-hairline-strong dark:text-ink-muted dark:hover:bg-white/10"
                  >
                    <Icon size={15} strokeWidth={2} />
                  </button>
                ))}
              </div>
            </div>

            <div ref={railRef} className="scrollbar-hide flex gap-4 overflow-x-auto p-1 pb-[18px]">
              {related.map((rel, i) => {
                const tint = RELATED_TINTS[i % RELATED_TINTS.length];
                const inCart = relAdded.includes(rel.sku);
                return (
                  <motion.div
                    key={rel.id}
                    initial={{ opacity: 0, y: 20, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: 0.2 + i * 0.06 }}
                    whileHover={{ y: -5, scale: 1.02 }}
                    className="group flex flex-none self-stretch"
                    data-related-card
                  >
                    <Link
                      href={`/products/${rel.id}`}
                      className="relative flex w-[236px] flex-none flex-col overflow-hidden rounded-[22px] border border-slate-900/[.07] bg-white/60 backdrop-blur-xl backdrop-saturate-150 transition-[border-color,box-shadow] duration-300 dark:border-white/5 dark:bg-surface/60"
                      style={{ boxShadow: "0 14px 34px -32px rgba(2,4,10,.5)" }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.borderColor = `${tint}80`;
                        e.currentTarget.style.boxShadow = `0 40px 80px -44px rgba(2,4,10,.66), 0 0 28px -8px ${tint}88`;
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.borderColor = "";
                        e.currentTarget.style.boxShadow = "0 14px 34px -32px rgba(2,4,10,.5)";
                      }}
                    >
                      <span
                        className="pointer-events-none absolute -top-[52%] right-[-24%] h-[260px] w-[260px] rounded-full opacity-10 blur-[64px] transition-opacity duration-500 group-hover:opacity-30"
                        style={{ background: `radial-gradient(circle,${tint},transparent 68%)` }}
                      />
                      <span className="relative m-3 mb-0 flex h-[132px] items-center justify-center overflow-hidden rounded-2xl bg-slate-100 dark:bg-surface-3">
                        {/* The same still the catalog grid shows; the outline
                            is only for products with no render of their own. */}
                        <ProductThumbnail
                          sku={rel.sku}
                          name={rel.name}
                          fallback={RELATED_OUTLINE}
                          sizes="212px"
                        />
                      </span>
                      <span className="relative flex flex-1 flex-col p-4">
                        <span className="line-clamp-2 block min-h-[2.6em] text-[13.5px] font-semibold leading-[1.3] tracking-[-.025em]">{keepUnits(rel.name)}</span>
                        <span className="mt-[3px] flex flex-wrap gap-x-1.5 text-[11px] text-slate-500 dark:text-ink-muted">
                          <span className="whitespace-nowrap">{packOf(rel)}</span>
                          {rel.gwp !== null && <span className="whitespace-nowrap">· GWP {format.number(rel.gwp)}</span>}
                        </span>
                        <span className="mt-auto flex items-end justify-between gap-3 pt-[13px]">
                          <span className="min-w-0">
                            <span className="block whitespace-nowrap text-[15px] font-semibold tabular-nums tracking-[-.03em]" data-rel-cylinder>
                              {eur(rel.cylinderPrice)}
                            </span>
                            {rel.pricedPerKg && (
                              <span className="block whitespace-nowrap text-[10.5px] text-slate-500 dark:text-ink-muted">
                                {tProducts("perKgAmount", { amount: eur(rel.pricePerKg) })}
                              </span>
                            )}
                          </span>
                          <motion.span
                            whileTap={{ scale: 0.9 }}
                            role="button"
                            aria-label={isPurchasable(rel) ? tHome("addToCart") : tProducts("requestQuote")}
                            onClick={(e) => {
                              // Off the shelf: no cart line — open the quote form, or let the card's link open the page.
                              if (!isPurchasable(rel) && !isQuoteOnly(rel)) return;
                              e.preventDefault();
                              e.stopPropagation();
                              if (isQuoteOnly(rel)) {
                                openQuoteRequest(rel);
                                return;
                              }
                              addItem({
                                sku: rel.sku,
                                name: rel.name,
                                variant: rel.weightLabel,
                                pricePerKg: rel.pricePerKg,
                                weightKg: rel.weightKg,
                                deposit: rel.cylinderDeposit,
                              });
                              setRelAdded((a) => [...a, rel.sku]);
                            }}
                            className={`flex h-9 w-9 flex-none items-center justify-center rounded-[12px] border transition-colors max-md:h-11 max-md:w-11 ${
                              inCart
                                ? "border-green-600 bg-green-600 text-white"
                                : "border-slate-900/[.07] bg-slate-100 text-slate-600 group-hover:border-blue-700 group-hover:bg-blue-700 group-hover:text-white dark:border-hairline dark:bg-surface-3 dark:text-ink-muted"
                            }`}
                          >
                            {inCart ? <Check size={14} strokeWidth={2.4} /> : isQuoteOnly(rel) ? <FileText size={14} strokeWidth={2} /> : <Plus size={14} strokeWidth={2} />}
                          </motion.span>
                        </span>
                      </span>
                    </Link>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </main>
      </div>

      </div>

      {(isAvailable || quoteOnly) && (
        <div
          // inert, not just aria-hidden: its button must not take focus while the bar is off screen.
          inert={!stickyOn}
          data-pdp-sticky={stickyOn ? "on" : "off"}
          className={`fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-[90] border-t border-slate-900/[.08] bg-white/85 px-4 py-2.5 backdrop-blur-md backdrop-saturate-150 transition-[transform,opacity] duration-300 md:hidden dark:border-white/[.08] dark:bg-slate-950/85 ${
            stickyOn ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1 basis-0">
              <div className="whitespace-nowrap text-[17px] font-semibold leading-tight tracking-[-.03em] tabular-nums" data-sticky-total>
                {priced ? eur(unitPrice * shownQty) : tProducts("priceOnRequest")}
              </div>
              <div className="line-clamp-2 text-[11px] leading-[1.3] text-slate-500 tabular-nums dark:text-ink-muted">
                {shownQty} × {packOf(product)} · {quoteOnly ? t("stockOrder", { days: leadTimeOf(product) }) : product.taxInclusive ? tProducts("finalPriceShort") : tProducts("exVatShort")}
              </div>
            </div>
            {isAvailable ? (
              <AddToCartButton added={added} onClick={addToCart} label={tHome("addToCart")} addedLabel={t("addedToCart")} className="h-11 text-[14px]" />
            ) : (
              <RequestQuoteButton onClick={requestQuote} label={tProducts("requestQuote")} className="h-11 text-[14px]" />
            )}
          </div>
        </div>
      )}

      <AuthModal isOpen={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} />
      <StockNotifyModal isOpen={notifyOpen} onClose={() => setNotifyOpen(false)} productId={product.id} productName={`${product.name} · ${packOf(product)}`} />
    </div>
  );
}

"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { AnimatePresence } from "framer-motion";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Check, ChevronDown, FlaskConical, Landmark, Loader2, Lock, LogIn, MapPin, MessageCircle, Package, Pencil, Phone, Plus, ShieldCheck, Store, Truck, Upload } from "lucide-react";
import CheckoutAddressForm from "./CheckoutAddressForm";
import QuoteCartBanner from "./QuoteCartBanner";
import { FgasVerifiedLine } from "./FgasGateAlert";
import { EYEBROW, MicroBadge, PRIMARY, ROW_ACTION_GHOST, SUMMARY_CARD, SURFACE, safetyTone } from "@/components/home/ui";
import type { SavedAddress } from "@/lib/actions/address";
import { updateBillingDetails } from "@/lib/actions/checkout";
import { calculateCartTotals, lineUnitPrice, pricingLineFor } from "@/lib/cart";
import { useCartStore } from "@/lib/store/cart";
import { useHydrated } from "@/lib/hooks/useHydrated";
import { usePackLabel } from "@/lib/hooks/usePackLabel";
import { imagePathForProduct } from "@/lib/productMedia";
import type { StoreProduct, UserAddress } from "@/lib/data";
import type { FgasSummary } from "@/lib/fgas";
import { requiresFgasCertificate } from "@/lib/fgasSubstances";
import FgasDocumentPicker, { type PickedDocument } from "./fgas/FgasDocumentPicker";
import WhatsAppAdminButton from "./fgas/WhatsAppAdminButton";
import ShippingQuoteButton from "./ShippingQuoteButton";
import { linesText, type ShippingQuoteLine } from "@/lib/shippingQuote";
import { useVisitorCountry } from "@/lib/hooks/useVisitorCountry";
import { adminWhatsAppLink, hasAdminWhatsApp } from "@/lib/whatsapp";
import { adPriceOptions } from "@/lib/pdpContent";
import { DELIVERY_COUNTRIES, countryCodeOf, countryName } from "@/lib/countries";
import { vatTreatmentFor, type VatTreatment } from "@/lib/vat";
import Select from "./ui/Select";

/**
 * /checkout — step 2 of 3, in the cart's language: the single-row header
 * with the step indicator, then 8 + 4 — one divided surface (delivery
 * address + delivery/PO note, payer details for the invoice, the lines being
 * reserved) beside the cart's summary card. Payment is always a bank
 * transfer: nothing is charged here, the next page is the requisites.
 */

/** Every code POST /api/checkout can answer with, mapped to a message. */
const ERROR_KEY: Record<string, string> = {
  UNAUTHENTICATED: "errorGeneric",
  ACCOUNT_EXISTS: "errorAccountExists",
  FGAS_DECLARATION_REQUIRED: "errorDeclaration",
  FGAS_DOCUMENT_REQUIRED: "errorDocument",
  FGAS_FILE_UNSUPPORTED: "errorFileType",
  FGAS_FILE_TOO_LARGE: "errorFileSize",
  FGAS_FILE_CORRUPT: "errorFileType",
  RATE_LIMITED: "errorRateLimited",
  FGAS_UNVERIFIED: "errorFgas",
  FGAS_EXPIRED: "errorFgasExpired",
  INVALID_INPUT: "errorGeneric",
  ADDRESS_NOT_FOUND: "errorAddress",
  // A size archived since it was added to the cart.
  PRODUCT_NOT_FOUND: "errorOutOfStock",
  OUT_OF_STOCK: "errorOutOfStock",
  PRICE_ON_REQUEST: "errorGeneric",
  QUOTE_INVALID: "errorQuote",
  ORDER_FAILED: "errorGeneric",
};

const TRUST = [
  { icon: FlaskConical, short: "trustCoa", long: "assuranceCoa" },
  { icon: Truck, short: "trustAdr", long: "assuranceFreight" },
  { icon: Lock, short: "trustFgas", long: "assuranceFgas" },
] as const;

export interface CheckoutPayer {
  name: string | null;
  email: string;
  companyName: string | null;
  vatNumber: string | null;
  billingEmail: string | null;
}

interface CheckoutPageProps {
  /** No session: contact + delivery are typed here (lib/guestCheckout). */
  guest?: boolean;
  addresses: UserAddress[];
  /** Live catalog — each line's deposit, badges and pack. */
  products: StoreProduct[];
  /** The buyer's certificate (effective status). */
  fgas: FgasSummary | null;
  payer: CheckoutPayer;
  /** Receiving bank, for the payment-method row. */
  bankName: string;
  /** The company selling — the name on the Impressum and the invoice (lib/legalEntity). */
  sellerName: string;
}

type ProofMethod = "UPLOAD" | "WHATSAPP";
interface CheckoutDraft {
  guest: Record<GuestKey, string>;
  note: string;
  certNumber: string;
}

/**
 * What has been typed so far, so a trip away and back — another language, the
 * cart, a link in the header — doesn't empty the form. In memory only: contact
 * details are never written to the browser's storage, and a reload or a closed
 * tab forgets them. The server never writes it (effects don't run there).
 */
let checkoutDraft: CheckoutDraft | null = null;
const keepDraft = (draft: CheckoutDraft | null) => {
  checkoutDraft = draft;
};

/** Guest details: big, readable, one column on a phone. */
const BIG_INPUT = "h-12 w-full rounded-[12px] border border-slate-900/[.16] bg-white px-3.5 text-[16px] text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-4 focus:ring-blue-600/15 dark:border-white/[.18] dark:bg-white/[.04] dark:text-white";
const GUEST_FIELDS = [
  { key: "email", type: "email", autoComplete: "email", span: true },
  { key: "name", type: "text", autoComplete: "name" },
  { key: "phone", type: "tel", autoComplete: "tel" },
  { key: "companyName", type: "text", autoComplete: "organization", optional: true, half: true },
  { key: "vatNumber", type: "text", autoComplete: "off", optional: true, half: true },
  { key: "street", type: "text", autoComplete: "address-line1", span: true },
  { key: "postalCode", type: "text", autoComplete: "postal-code", half: true },
  { key: "city", type: "text", autoComplete: "address-level2", half: true },
  { key: "country", type: "text", autoComplete: "country-name", span: true },
] as const;
type GuestKey = (typeof GUEST_FIELDS)[number]["key"];
const GUEST_EMPTY = Object.fromEntries(GUEST_FIELDS.map((f) => [f.key, ""])) as Record<GuestKey, string>;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const INPUT = "h-10 w-full rounded-[12px] border border-slate-900/[.12] bg-white px-3 text-[13.5px] text-slate-900 placeholder:text-slate-400 focus:border-blue-600/50 focus:outline-none dark:border-white/[.14] dark:bg-white/[.04] dark:text-white";

function SectionHead({ n, title, action }: { n: number; title: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="m-0 flex items-center gap-2.5 text-[15px] font-semibold tracking-[-.02em]">
        <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-[#0B1020] text-[12px] font-semibold text-white dark:bg-white dark:text-slate-900">{n}</span>
        {title}
      </h2>
      {action}
    </div>
  );
}

export default function CheckoutPage({ guest = false, addresses: savedAddresses, products, fgas, payer: initialPayer, bankName, sellerName }: CheckoutPageProps) {
  const t = useTranslations("Checkout");
  const tProof = useTranslations("FgasProof");
  const tShip = useTranslations("ShippingQuote");
  const locale = useLocale();
  const tCart = useTranslations("Cart");
  const tFooter = useTranslations("Footer");
  const tDash = useTranslations("ProfileDashboard");
  const format = useFormatter();
  const router = useRouter();
  const packLabel = usePackLabel();
  const [placing, setPlacing] = useState(false);
  // A guest never has an account certificate (lib/guestCheckout).
  const fgasCleared = !guest && fgas?.status === "VERIFIED";

  // ── Guest: who is buying, and where it goes ──
  const [guestForm, setGuestForm] = useState(() => checkoutDraft?.guest ?? GUEST_EMPTY);
  const [guestErrors, setGuestErrors] = useState<Set<GuestKey>>(new Set());
  const setGuestField = (key: GuestKey, value: string) => {
    setGuestForm((f) => ({ ...f, [key]: value }));
    if (guestErrors.has(key)) setGuestErrors((e) => new Set([...e].filter((k) => k !== key)));
  };
  const validateGuest = () => {
    const bad = new Set<GuestKey>();
    for (const f of GUEST_FIELDS) if (!("optional" in f) && guestForm[f.key].trim().length < (f.key === "phone" ? 6 : 2)) bad.add(f.key);
    if (!EMAIL_RE.test(guestForm.email.trim())) bad.add("email");
    if (guestForm.phone && !/^[\d\s+()./-]+$/.test(guestForm.phone)) bad.add("phone");
    setGuestErrors(bad);
    return bad.size === 0;
  };
  const [accountExists, setAccountExists] = useState(false);

  // ── F-Gas proof for THIS order (lib/orderFgas) ──
  // "Send it after ordering" (WHATSAPP to the API: the order is reserved
  // without a document) unless a document has been added: a certificate that
  // isn't at hand must never stop the request. The upload is a closed panel.
  const [uploadOpen, setUploadOpen] = useState(false);
  const [proofDoc, setProofDoc] = useState<PickedDocument | null>(null);
  const proofMethod: ProofMethod = proofDoc ? "UPLOAD" : "WHATSAPP";
  const [certNumber, setCertNumber] = useState(() => checkoutDraft?.certNumber ?? "");
  const [declared, setDeclared] = useState(false);
  const [fgasError, setFgasError] = useState<string | null>(null);

  // Addresses created here, before the server component has caught up; the
  // refresh below takes over once the same row arrives from the server.
  const [createdAddresses, setCreatedAddresses] = useState<SavedAddress[]>([]);
  const addresses = useMemo(() => {
    const fromServer = new Set(savedAddresses.map((a) => a.id));
    return [...savedAddresses, ...createdAddresses.filter((a) => !fromServer.has(a.id))];
  }, [savedAddresses, createdAddresses]);
  const [addressId, setAddressId] = useState<string | null>(savedAddresses.find((a) => a.isDefault)?.id ?? savedAddresses[0]?.id ?? null);
  // With nothing saved, the form IS the address block.
  const [addingAddress, setAddingAddress] = useState(savedAddresses.length === 0);
  const hasAddresses = addresses.length > 0;
  const [note, setNote] = useState(() => checkoutDraft?.note ?? "");
  // Starts open when a note was typed before (a language switch); then it is the buyer's to open and close.
  const [noteOpen] = useState(() => Boolean(checkoutDraft?.note));
  useEffect(() => keepDraft({ guest: guestForm, note, certNumber }), [guestForm, note, certNumber]);

  const handleAddressSaved = (address: SavedAddress) => {
    setCreatedAddresses((current) => [...current, address]);
    setAddressId(address.id);
    setAddingAddress(false);
    toast.success(t("adrFormSaved"));
    router.refresh();
  };

  // ── Payer (invoice) details, editable in place ──
  const [payer, setPayer] = useState(initialPayer);
  const [editingPayer, setEditingPayer] = useState(false);
  const [draft, setDraft] = useState({ companyName: payer.companyName ?? "", vatNumber: payer.vatNumber ?? "", billingEmail: payer.billingEmail ?? "" });
  const [payerError, setPayerError] = useState<string | null>(null);
  const [savingPayer, startSavePayer] = useTransition();
  const savePayer = () =>
    startSavePayer(async () => {
      setPayerError(null);
      const result = await updateBillingDetails(draft);
      if (!result.ok) {
        setPayerError(result.field === "vatNumber" ? t("payerErrorVat") : result.field === "billingEmail" ? t("payerErrorEmail") : t("payerError"));
        return;
      }
      setPayer((p) => ({ ...p, companyName: result.companyName, vatNumber: result.vatNumber, billingEmail: result.billingEmail }));
      setEditingPayer(false);
      toast.success(t("payerSaved"));
    });

  // ── Basket ──
  const items = useCartStore((s) => s.items);
  const clearCart = useCartStore((s) => s.clear);
  const quote = useCartStore((s) => s.quote);
  const dropQuote = useCartStore((s) => s.dropQuote);
  const hydrated = useHydrated();
  const shownItems = hydrated ? items : [];
  const eur = (value: number) => format.number(value, { style: "currency", currency: "EUR" });
  const bySku = new Map(products.map((p) => [p.sku, p]));

  // An F-Gas basket: the EU 2024/573 declaration always; without a
  // certificate in force (always, for a guest) the proof for this order —
  // a document now, or on WhatsApp before dispatch. The order is then
  // reserved and verified by an admin (lib/orderFgas); prepareOrder and
  // lib/shipping/update hold the line on the server.
  const needsFgas = shownItems.some((i) => {
    const p = bySku.get(i.sku);
    return p ? requiresFgasCertificate(p) : true;
  });
  const needsProof = needsFgas && !fgasCleared;

  // GA4 begin_checkout + Ads "Begin Checkout" fire on the cart's checkout
  // CTA (lib/adsConversions trackBeginCheckout), not here: guests are sent to
  // /auth before this page ever mounts.
  const totalLines = shownItems.map((i) => pricingLineFor(i, quote ? null : bySku.get(i.sku)));
  // VAT from the delivery country + VAT id (lib/vat) — a preview: placing the
  // order re-decides it on the server, with the EU VIES register for a
  // foreign EU id. Tax-inclusive lines are 0% whoever buys (lib/cart): the
  // treatment then only names the legal basis (reverse charge / export).
  const vatCountry = guest ? countryCodeOf(guestForm.country) : (() => {
        const a = addresses.find((x) => x.id === addressId);
        return countryCodeOf(a?.country) ?? countryCodeOf(a?.fullAddress?.split(",").pop() ?? null);
      })();
  const vatPreview = vatTreatmentFor({ country: vatCountry, vatId: guest ? guestForm.vatNumber : payer.vatNumber });
  const { count, subtotal, depositUnits, deposit, shipping, vat, total, taxInclusive, deliverySeparate } = calculateCartTotals(totalLines, { vatRate: vatPreview.rate });
  const VAT_LABEL: Record<VatTreatment, string> = {
    EU_B2B: tCart("vatEuB2b"),
    EXPORT: t("vatExport"),
    // Standard goods: 20% on the goods and the ADR freight. Tax-inclusive lines only: 0%, sold without VAT.
    DOMESTIC: taxInclusive ? tCart("vatZero") : t("vatRate", { rate: 20 }),
    EU_NO_VAT_ID: taxInclusive ? tCart("vatZero") : t("vatRate", { rate: 20 }),
  };
  const vatHint =
    vatPreview.treatment === "EU_B2B" ? t("vatHintVies")
    : vatPreview.treatment === "EXPORT" ? t("vatHintExport")
    : taxInclusive ? t("vatHintZero")
    : vatPreview.treatment === "EU_NO_VAT_ID" ? t("vatHintAddId") : t("vatHintDomestic");

  // Selection is only real if the row still exists.
  const addressSelected = guest || (addressId !== null && addresses.some((a) => a.id === addressId));
  const canPlace = shownItems.length > 0 && addressSelected && !placing && !editingPayer;

  // "Invoice issued instantly" only holds when no certificate check comes first.
  const bankLine = needsProof || deliverySeparate ? `${t("bankTransferShort")} · ${bankName}` : t("bankPill", { bank: bankName });

  // The WhatsApp message: the basket and how to reach them, typed in for the buyer.
  const contact = guest
    ? { company: guestForm.companyName || guestForm.name || "—", email: guestForm.email || "—", phone: guestForm.phone || "—" }
    : { company: payer.companyName || payer.name || "—", email: payer.email || "—", phone: addresses.find((a) => a.id === addressId)?.phone || "—" };
  const waItems = shownItems.map((i) => `• ${i.name} ${packLabel(bySku.get(i.sku)?.weightKg ?? 0, bySku.get(i.sku)?.containerType, true)} × ${i.qty}`).join("\n");
  const waMessage = tProof("waCartMessage", { items: waItems, ...contact });

  // The help strip: "what does ADR shipping cost?" with the basket and the
  // delivery country already typed. A plain wa.me link inside
  // [data-contact-location="checkout_help"], so B2BClickTracker reports it
  // once (GA4 b2b_contact_click, Ads contactClick value 0, Meta Contact).
  // No contact details in it — the buyer hasn't asked to share them yet.
  const visitorCountry = useVisitorCountry();
  const helpCountry = vatCountry ?? visitorCountry;
  const quoteLines: ShippingQuoteLine[] = shownItems.map((i) => {
    const p = bySku.get(i.sku);
    return { sku: i.sku, qty: i.qty, label: p?.pricedPerKg ? `${i.name} ${format.number(p.weightKg, { maximumFractionDigits: 2 })} kg` : i.name };
  });
  const helpItems = linesText(quoteLines);
  const helpHref =
    hasAdminWhatsApp() && shownItems.length > 0
      ? adminWhatsAppLink(helpCountry ? tShip("waMessage", { items: helpItems, country: countryName(helpCountry, locale) }) : tShip("waMessageNoCountry", { items: helpItems }))
      : null;

  // One line under the order button, each part only where it holds for this
  // basket: no account (guests), 0% VAT (all lines sold without VAT), the
  // per-cylinder deposit with no rental (when one is charged — named only if
  // every cylinder carries the same amount), ADR at carrier rates (deliverySeparate).
  const unitDeposits = [...new Set(shownItems.map((i) => bySku.get(i.sku)?.cylinderDeposit ?? 0).filter((d) => d > 0))];
  const reassurance = [
    guest && t("reassureGuest"),
    taxInclusive && t("reassureVat"),
    deposit > 0 && unitDeposits.length === 1 && t("reassureDeposit", { deposit: format.number(unitDeposits[0], adPriceOptions(unitDeposits[0])) }),
    deliverySeparate && t("reassureAdr"),
  ].filter((part): part is string => Boolean(part));

  const submitting = useRef(false);
  const submitOrder = async () => {
    // Synchronous latch: `placing` only disables the button on the next render.
    if (submitting.current) return;
    if (guest ? !validateGuest() : !addressId) {
      toast.error(t(guest ? "errorDetails" : "errorAddress"));
      document.querySelector("[data-guest-block]")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (shownItems.length === 0) return;
    setFgasError(null);
    if (needsFgas && !declared) {
      setFgasError(t("errorDeclaration"));
      document.querySelector("[data-fgas-declaration]")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    submitting.current = true;
    setPlacing(true);
    setAccountExists(false);
    try {
      const payload = {
        ...(guest ? { guest: Object.fromEntries(Object.entries(guestForm).map(([k, v]) => [k, v.trim()])) } : { addressId }),
        items: shownItems.map((i) => ({ sku: i.sku, qty: i.qty })),
        ...(quote ? { quoteId: quote.id } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
        ...(needsFgas ? { fgas: { method: needsProof ? proofMethod : "UPLOAD", declaration: true, ...(certNumber.trim() ? { certificateNumber: certNumber.trim() } : {}) } } : {}),
        locale,
      };
      const withFile = needsProof && proofDoc;
      let body: BodyInit;
      if (withFile) {
        const form = new FormData();
        form.append("payload", JSON.stringify(payload));
        form.append("fgasDocument", proofDoc.file, proofDoc.file.name);
        body = form;
      } else body = JSON.stringify(payload);
      const response = await fetch("/api/checkout", { method: "POST", ...(withFile ? {} : { headers: { "Content-Type": "application/json" } }), body });
      const result = (await response.json().catch(() => ({ ok: false, code: response.status === 413 ? "FGAS_FILE_TOO_LARGE" : undefined }))) as { ok: true; orderId: string; orderNumber: string; accessToken?: string } | { ok: false; code?: string };
      if (!response.ok || !result.ok) {
        submitting.current = false;
        setPlacing(false);
        const code = "code" in result ? result.code : undefined;
        if (code === "QUOTE_INVALID") dropQuote();
        if (code === "ACCOUNT_EXISTS") setAccountExists(true);
        if (code?.startsWith("FGAS_")) setFgasError(t(ERROR_KEY[code] ?? "errorGeneric"));
        toast.error(t(ERROR_KEY[code ?? ""] ?? "errorGeneric"));
        return;
      }
      // The order is committed and the stock reserved — the basket is spent.
      clearCart();
      keepDraft(null);
      toast.success(t("toastOrderPlaced"));
      router.push({ pathname: "/checkout/success", query: { orderId: result.orderId, ...(result.accessToken ? { t: result.accessToken } : {}) } });
    } catch {
      submitting.current = false;
      setPlacing(false);
      toast.error(t("errorGeneric"));
    }
  };

  const steps = [
    { n: 1, label: t("step1"), state: "done" as const },
    { n: 2, label: t("step2"), state: "current" as const },
    { n: 3, label: t("step3"), state: "next" as const },
  ];

  return (
    <div className="relative overflow-x-clip">
      <main className="relative mx-auto max-w-7xl px-4 pb-28 pt-6 sm:px-8 md:pb-24 md:pt-9" data-checkout>
        {/* ── Header bar: title left, steps + way back right ── */}
        <div className="mb-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-4 lg:flex-nowrap" data-checkout-header>
          <div className="min-w-0 flex-1">
            <h1 className="m-0 text-[28px] font-semibold leading-[1.1] tracking-[-.04em] sm:text-[34px]">{t("title")}</h1>
            <p className="m-0 mt-2 text-[14px] leading-[1.55] text-slate-500 dark:text-ink-muted" data-checkout-meta>
              {t("lead")}
            </p>
            {guest && (
              <p className="m-0 mt-2 text-[14px] text-slate-600 dark:text-slate-300" data-checkout-signin>
                {t("signInPrompt")}{" "}
                <Link href={{ pathname: "/auth", query: { callbackUrl: "/checkout" } }} className="font-semibold text-blue-700 underline-offset-2 hover:underline dark:text-blue-400">
                  <LogIn size={14} strokeWidth={2.2} className="mr-1 inline -translate-y-px" />
                  {t("signInLink")}
                </Link>
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:justify-between sm:flex-none lg:pt-1">
            <ol className="m-0 flex list-none items-center gap-1 p-0" aria-label={t("stepsLabel")} data-checkout-steps>
              {steps.map((s, i) => (
                <li key={s.n} className="flex items-center gap-1">
                  {i > 0 && <span aria-hidden className="h-px w-3 bg-slate-900/[.15] dark:bg-white/[.2]" />}
                  {s.state === "done" ? (
                    <Link href="/cart" className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 text-[12px] font-semibold text-emerald-800 max-sm:h-10 dark:text-emerald-300" data-step="done">
                      <Check size={12} strokeWidth={3} />
                      <span>
                        {s.n}
                        <span className="max-sm:sr-only">. {s.label}</span>
                      </span>
                    </Link>
                  ) : (
                    <span
                      aria-current={s.state === "current" ? "step" : undefined}
                      className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12px] font-semibold max-sm:h-10 max-sm:min-w-10 max-sm:justify-center ${s.state === "current" ? "bg-[#0B1020] text-white dark:bg-white dark:text-slate-900" : "border border-slate-900/[.12] text-slate-500 dark:border-white/[.14] dark:text-ink-muted"}`}
                      data-step={s.state}
                    >
                      {s.state === "current" && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />}
                      <span>
                        {s.n}
                        {/* Phones: only the current step is spelled out, so the row fits beside "Back to cart". */}
                        <span className={s.state === "current" ? "" : "max-sm:sr-only"}>. {s.label}</span>
                      </span>
                    </span>
                  )}
                </li>
              ))}
            </ol>
            <Link href="/cart" className="inline-flex h-8 items-center gap-1 px-1.5 text-[12.5px] font-semibold text-slate-600 max-sm:h-10 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white" data-back-to-cart>
              <ArrowLeft size={13} strokeWidth={2.4} />
              {t("backToCart")}
            </Link>
          </div>
        </div>

        {/* What a first-time buyer fears before typing anything: paying now, and a
            freight cost nobody named. Three steps, then who is selling. The
            links open in a new tab, so the form stays. */}
        {(!hydrated || shownItems.length > 0) && (
          <section aria-label={t("flowLabel")} className={`mb-6 px-5 py-4 max-sm:px-4 max-sm:py-3.5 ${SURFACE}`} data-checkout-strip>
            <ol className="m-0 grid list-none gap-x-6 gap-y-3 p-0 md:grid-cols-3" data-checkout-flow>
              {([1, 2, 3] as const).map((n) => (
                <li key={n} className="flex items-start gap-3" data-flow-step={n}>
                  <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-emerald-600/[.12] text-[13px] font-semibold tabular-nums text-emerald-800 dark:bg-emerald-400/[.14] dark:text-emerald-300" aria-hidden>
                    {n}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[14.5px] font-semibold leading-[1.35] tracking-[-.015em] text-slate-900 dark:text-white">{t(`flow${n}Title`)}</span>
                    <span className="mt-0.5 block text-[13px] leading-[1.45] text-slate-600 dark:text-slate-300">{t(`flow${n}Body`)}</span>
                  </span>
                </li>
              ))}
            </ol>
            <p className="m-0 mt-3 flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-slate-900/[.07] pt-2.5 text-[12.5px] text-slate-600 dark:border-white/[.08] dark:text-ink-muted" data-strip="seller">
              <span className="inline-flex items-center gap-1.5">
                <Store size={14} strokeWidth={2} className="flex-none text-slate-500 dark:text-ink-muted" aria-hidden />
                {t("stripSeller", { name: sellerName })}
              </span>
              {(["linkImpressum", "linkShipping"] as const).map((key) => (
                <Link
                  key={key}
                  href={key === "linkImpressum" ? "/legal/impressum" : "/shipping"}
                  target="_blank"
                  rel="noopener"
                  title={t("opensNewTab")}
                  className="font-medium text-slate-600 underline underline-offset-2 hover:text-blue-700 max-md:inline-flex max-md:min-h-10 max-md:items-center dark:text-ink-muted dark:hover:text-blue-300"
                  data-strip-link={key}
                >
                  {tFooter(key)}
                </Link>
              ))}
            </p>
          </section>
        )}

        {!hydrated ? (
          // The basket is read from the browser: until then hold the page's shape, never "your cart is empty".
          <div className="grid animate-pulse grid-cols-1 items-start gap-6 lg:grid-cols-12" aria-hidden data-checkout-skeleton>
            <div className="h-[1200px] rounded-[22px] border border-slate-900/[.06] bg-white/60 lg:col-span-8 dark:border-white/[.06] dark:bg-white/[.03]" />
            <div className="h-[560px] rounded-[22px] border border-slate-900/[.06] bg-white/60 lg:col-span-4 dark:border-white/[.06] dark:bg-white/[.03]" />
          </div>
        ) : shownItems.length === 0 ? (
          <div className={`${SURFACE} px-5 py-14 text-center`} data-checkout-empty>
            <p className="m-0 mb-4 text-[14px] text-slate-500 dark:text-ink-muted">{tCart("cartEmpty")}</p>
            <Link href="/products" className="text-[13.5px] font-semibold text-blue-700 dark:text-blue-400">
              {tCart("browseCylinders")}
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            {/* ── Left: one divided surface ── */}
            <div className={`min-w-0 lg:col-span-8 ${SURFACE} divide-y divide-slate-900/[.06] dark:divide-white/[.06]`} data-checkout-surface data-clarity-mask="true">
              {/* 1 · Guest: contact + delivery address, typed here */}
              {guest && (
                <section className="px-5 py-5" data-guest-block>
                  <SectionHead n={1} title={t("sectionContact")} />
                  {accountExists && (
                    <p role="alert" className="m-0 mt-4 rounded-[12px] border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-[14px] leading-[1.5] text-amber-900 dark:text-amber-200" data-account-exists>
                      {t("errorAccountExists")}{" "}
                      <Link href={{ pathname: "/auth", query: { callbackUrl: "/checkout" } }} className="font-semibold underline">
                        {t("signInLink")}
                      </Link>
                    </p>
                  )}
                  <div className="mt-4 grid grid-cols-2 items-end gap-x-2.5 gap-y-3.5 sm:gap-x-3.5">
                    {GUEST_FIELDS.map((f) => (
                      <label key={f.key} className={`block min-w-0 ${"span" in f && f.span ? "col-span-2" : "half" in f && f.half ? "" : "max-sm:col-span-2"}`}>
                        <span className="mb-1.5 block text-[14px] font-semibold text-slate-700 dark:text-slate-200">
                          {t(`guest_${f.key}`)}
                          {"optional" in f && f.optional && <span className="ml-1 inline-block font-normal text-slate-500 dark:text-ink-muted">({t("optional")})</span>}
                        </span>
                        {f.key === "country" ? (
                          <Select
                            value={guestForm.country}
                            onChange={(e) => setGuestField("country", e.target.value)}
                            autoComplete="country"
                            aria-invalid={guestErrors.has("country")}
                            className={`${BIG_INPUT} ${guestErrors.has("country") ? "border-red-500 ring-4 ring-red-500/15" : ""} ${guestForm.country ? "" : "text-slate-400"}`}
                            data-guest-input="country"
                          >
                            <option value="">{t("countryPlaceholder")}</option>
                            {[...DELIVERY_COUNTRIES]
                              .map((code) => ({ code, name: countryName(code, locale) }))
                              .sort((a, b) => a.name.localeCompare(b.name, locale))
                              .map((c) => (
                                <option key={c.code} value={c.code}>
                                  {c.name}
                                </option>
                              ))}
                          </Select>
                        ) : (
                        <input
                          value={guestForm[f.key]}
                          onChange={(e) => setGuestField(f.key, e.target.value.slice(0, f.key === "email" ? 254 : 200))}
                          type={f.type}
                          autoComplete={f.autoComplete}
                          inputMode={f.type === "tel" ? "tel" : f.type === "email" ? "email" : undefined}
                          aria-invalid={guestErrors.has(f.key)}
                          className={`${BIG_INPUT} ${guestErrors.has(f.key) ? "border-red-500 ring-4 ring-red-500/15" : ""}`}
                          data-guest-input={f.key}
                        />
                        )}
                      </label>
                    ))}
                  </div>
                  {/* Rarely needed, so folded; open when something is typed. How the order is paid is in the steps above and in the summary. */}
                  <details className="group mt-3.5" open={noteOpen} data-checkout-optional>
                    <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1.5 text-[14px] font-semibold text-blue-700 dark:text-blue-400 [&::-webkit-details-marker]:hidden">
                      <Plus size={15} strokeWidth={2.4} className="transition-transform group-open:rotate-45" aria-hidden />
                      {t("optionalGroup")}
                    </summary>
                    <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 280))} maxLength={280} aria-label={t("noteLabel")} placeholder={t("notePlaceholder")} className={`${BIG_INPUT} mt-1.5`} data-checkout-note />
                  </details>
                </section>
              )}

              {/* 1 · Delivery address */}
              {!guest && (
              <section className="px-5 py-5" data-shipping-block>
                <SectionHead
                  n={1}
                  title={t("sectionAddress")}
                  action={
                    hasAddresses && !addingAddress ? (
                      <div className="flex items-center gap-2">
                        <Link href="/profile?tab=addresses" className="text-[12.5px] font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white" data-change-addresses>
                          {t("changeAddresses")}
                        </Link>
                        <button type="button" onClick={() => setAddingAddress(true)} className={ROW_ACTION_GHOST} data-add-address>
                          <Plus size={14} strokeWidth={2.4} />
                          {t("adrFormAddNew")}
                        </button>
                      </div>
                    ) : null
                  }
                />
                <div role="radiogroup" aria-label={t("sectionAddress")} className="mt-4 flex flex-col gap-2 empty:hidden">
                  {addresses.map((address) => {
                    const selected = address.id === addressId;
                    const site = "siteType" in address ? (address as UserAddress).siteType : null;
                    return (
                      <button
                        key={address.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setAddressId(address.id)}
                        data-address-card={address.id}
                        className={`flex items-start gap-3 rounded-[16px] border p-3.5 text-left transition-colors ${selected ? "border-blue-700 bg-blue-600/[.04] ring-2 ring-blue-600/15 dark:border-blue-400 dark:bg-blue-400/[.06]" : "border-slate-900/[.1] hover:bg-slate-900/[.02] dark:border-white/[.12] dark:hover:bg-white/[.03]"}`}
                      >
                        <span className={`mt-0.5 flex h-5 w-5 flex-none items-center justify-center rounded-full border-2 ${selected ? "border-blue-700 bg-blue-700 text-white dark:border-blue-400 dark:bg-blue-400 dark:text-slate-900" : "border-slate-300 text-transparent dark:border-white/25"}`}>
                          <Check size={11} strokeWidth={3} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[14px] font-semibold tracking-[-.015em]">{address.title}</span>
                            {site && <MicroBadge data-address-site={site}>{tDash(`adrSite_${site}`)}</MicroBadge>}
                            {address.isDefault && <MicroBadge tone="info">{t("defaultBadge")}</MicroBadge>}
                          </span>
                          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12.5px] text-slate-500 dark:text-ink-muted">
                            <span>{address.recipientName}</span>
                            {address.phone && (
                              <span className="inline-flex items-center gap-1">
                                <Phone size={11} strokeWidth={2.2} />
                                {address.phone}
                              </span>
                            )}
                          </span>
                          <span className="mt-0.5 flex items-start gap-1 text-[12.5px] text-slate-500 dark:text-ink-muted">
                            <MapPin size={11} strokeWidth={2.2} className="mt-[3px] flex-none" />
                            {address.fullAddress}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                <AnimatePresence initial={false}>
                  {addingAddress && (
                    <div className="mt-4">
                      <CheckoutAddressForm key="address-form" canCancel={hasAddresses} onCancel={() => setAddingAddress(false)} onSaved={handleAddressSaved} />
                    </div>
                  )}
                </AnimatePresence>
                <label className="mt-4 block">
                  <span className="mb-1.5 block text-[12.5px] font-semibold text-slate-600 dark:text-slate-300">{t("noteLabel")}</span>
                  <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 280))} maxLength={280} placeholder={t("notePlaceholder")} className={INPUT} data-checkout-note />
                </label>
              </section>
              )}

              {/* 2 · Payer for the invoice + how it's paid */}
              {!guest && (
              <section className="px-5 py-5" data-payer-block>
                <SectionHead
                  n={2}
                  title={t("sectionPayer")}
                  action={
                    !editingPayer ? (
                      <button type="button" onClick={() => setEditingPayer(true)} className={ROW_ACTION_GHOST} data-payer-edit>
                        <Pencil size={13} strokeWidth={2.2} />
                        {t("payerEdit")}
                      </button>
                    ) : null
                  }
                />
                {editingPayer ? (
                  <div className="mt-4 grid gap-3 sm:grid-cols-3" data-payer-form>
                    {(["companyName", "vatNumber", "billingEmail"] as const).map((k) => (
                      <label key={k} className="block">
                        <span className="mb-1.5 block text-[12px] font-semibold text-slate-600 dark:text-slate-300">{t(`payer_${k}`)}</span>
                        <input value={draft[k]} onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))} type={k === "billingEmail" ? "email" : "text"} placeholder={k === "billingEmail" ? payer.email : undefined} className={INPUT} data-payer-input={k} />
                      </label>
                    ))}
                    <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
                      <button type="button" onClick={savePayer} disabled={savingPayer} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-blue-700 px-4 text-[12.5px] font-semibold text-white hover:bg-blue-800 disabled:opacity-60" data-payer-save>
                        {savingPayer && <Loader2 size={13} className="animate-spin" />}
                        {t("payerSave")}
                      </button>
                      <button type="button" onClick={() => { setEditingPayer(false); setPayerError(null); }} className={ROW_ACTION_GHOST}>
                        {t("payerCancel")}
                      </button>
                      {payerError && <span className="text-[12.5px] font-semibold text-red-600 dark:text-red-400" data-payer-error>{payerError}</span>}
                    </div>
                  </div>
                ) : (
                  <dl className="m-0 mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-3" data-payer-view>
                    {[
                      { k: "companyName", v: payer.companyName },
                      { k: "vatNumber", v: payer.vatNumber },
                      { k: "billingEmail", v: payer.billingEmail || payer.email },
                    ].map(({ k, v }) => (
                      <div key={k} className="min-w-0" data-payer-field={k}>
                        <dt className="text-[12px] text-slate-500 dark:text-ink-muted">{t(`payer_${k}`)}</dt>
                        <dd className={`m-0 mt-0.5 truncate text-[13.5px] font-semibold ${v ? "" : "font-normal text-slate-400"}`}>{v || t("payerNotSet")}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                <div className="mt-4 flex items-center gap-2.5 rounded-[14px] border border-slate-900/[.08] bg-slate-50/80 px-3.5 py-2.5 text-[12.5px] dark:border-white/[.08] dark:bg-white/[.03]" data-bank-pill>
                  <Landmark size={15} strokeWidth={2} className="flex-none text-blue-700 dark:text-blue-400" />
                  <span className="min-w-0">{bankLine}</span>
                </div>
              </section>
              )}

              {/* F-Gas (EU 2024/573): the declaration, and the proof for this order */}
              {needsFgas && (
                <section className="px-5 py-5" data-fgas-block data-fgas-mode={needsProof ? "proof" : "account"}>
                  <SectionHead
                    n={guest ? 2 : 3}
                    title={tProof("title")}
                    action={
                      needsProof ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/25 bg-emerald-500/[.1] px-3 py-1 text-[12.5px] font-semibold text-emerald-800 dark:border-emerald-400/30 dark:text-emerald-300" data-fgas-later-badge>
                          <Check size={13} strokeWidth={2.8} aria-hidden />
                          {tProof("laterBadge")}
                        </span>
                      ) : null
                    }
                  />
                  {needsProof ? (
                    <>
                      <div className="mt-4 flex items-start gap-3 rounded-[14px] bg-emerald-500/[.07] px-3.5 py-3 dark:bg-emerald-400/[.07]" data-fgas-later>
                        <Check size={18} strokeWidth={2.6} className="mt-0.5 flex-none text-emerald-700 dark:text-emerald-400" aria-hidden />
                        <span className="min-w-0">
                          <span className="block text-[15px] font-semibold leading-snug">{tProof("methodWhatsapp")}</span>
                          <span className="mt-0.5 block text-[13.5px] leading-[1.5] text-slate-600 dark:text-slate-300">{tProof("laterHint")}</span>
                        </span>
                      </div>
                      <div className="mt-2.5 rounded-[14px] border border-slate-900/[.1] dark:border-white/[.12]" data-fgas-upload={uploadOpen ? "open" : "closed"}>
                        <button type="button" onClick={() => setUploadOpen((v) => !v)} aria-expanded={uploadOpen} aria-controls="fgas-upload-panel" className="flex min-h-12 w-full items-center gap-3 px-3.5 py-2.5 text-left text-[14px] font-semibold leading-[1.4]" data-fgas-upload-toggle>
                          <Upload size={16} strokeWidth={2.2} className="flex-none text-blue-700 dark:text-blue-400" aria-hidden />
                          <span className="min-w-0 flex-1">{tProof("uploadToggle")}</span>
                          <ChevronDown size={16} strokeWidth={2.2} className={`flex-none text-slate-500 transition-transform ${uploadOpen ? "rotate-180" : ""}`} aria-hidden />
                        </button>
                        {uploadOpen && (
                          <div id="fgas-upload-panel" className="grid gap-3.5 border-t border-slate-900/[.08] p-3.5 dark:border-white/[.1]">
                            <FgasDocumentPicker value={proofDoc} onChange={(d) => { setProofDoc(d); setFgasError(null); }} disabled={placing} />
                            <label className="block">
                              <span className="mb-1.5 block text-[14px] font-semibold text-slate-700 dark:text-slate-200">
                                {tProof("numberLabel")} <span className="font-normal text-slate-500 dark:text-ink-muted">({t("optional")})</span>
                              </span>
                              <input value={certNumber} onChange={(e) => setCertNumber(e.target.value.slice(0, 80))} placeholder={tProof("numberPlaceholder")} className={`${BIG_INPUT} font-mono`} data-fgas-number />
                            </label>
                            <WhatsAppAdminButton message={waMessage} location="checkout_fgas_whatsapp" quiet />
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="mt-4">
                      <FgasVerifiedLine fgas={fgas} />
                    </div>
                  )}
                  <label className={`mt-4 flex cursor-pointer items-start gap-3 rounded-[14px] border-2 p-3.5 ${declared ? "border-emerald-600/50 bg-emerald-500/[.06]" : fgasError && !declared ? "border-red-500/60" : "border-slate-900/[.12] dark:border-white/[.14]"}`} data-fgas-declaration>
                    <input type="checkbox" checked={declared} onChange={(e) => { setDeclared(e.target.checked); setFgasError(null); }} className="mt-0.5 h-6 w-6 flex-none accent-blue-700" data-fgas-declaration-input />
                    <span className="text-[14.5px] leading-[1.55] text-slate-800 dark:text-slate-100">
                      <ShieldCheck size={15} strokeWidth={2.2} className="mr-1 inline -translate-y-px text-blue-700 dark:text-blue-400" />
                      {t("declaration")}
                    </span>
                  </label>
                  {fgasError && (
                    <p role="alert" className="m-0 mt-2.5 text-[14px] font-semibold text-red-700 dark:text-red-400" data-fgas-error>
                      {fgasError}
                    </p>
                  )}
                </section>
              )}

              {/* Lines being reserved */}
              <section data-items-block>
                <div className="px-5 pt-5">
                  <SectionHead n={(guest ? 2 : 3) + (needsFgas ? 1 : 0)} title={t("sectionItems")} />
                </div>
                <div className="mt-3 divide-y divide-slate-900/[.06] dark:divide-white/[.06]">
                  {shownItems.map((item) => {
                    const p = bySku.get(item.sku);
                    const pricing = pricingLineFor(item, quote ? null : p);
                    const unit = lineUnitPrice(pricing);
                    const perKg = p ? p.pricedPerKg : pricing.weightKg !== 1;
                    const image = p ? imagePathForProduct(p) : null;
                    const safety = p?.gwpClass && p.gwpClass !== "n/a" ? p.gwpClass : null;
                    return (
                      <div key={item.sku} className="flex items-center gap-3.5 px-5 py-3.5" data-checkout-item={item.sku}>
                        <span className="flex h-12 w-12 flex-none items-center justify-center overflow-hidden rounded-[14px] border border-slate-900/[.08] bg-slate-50 dark:border-white/[.1] dark:bg-white/[.04]">
                          {image ? <Image src={image} alt="" width={48} height={48} sizes="48px" className="h-full w-full object-contain p-1" /> : <Package size={18} strokeWidth={1.8} className="text-slate-400" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[14px] font-semibold tracking-[-.015em]">{item.name}</div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12.5px] text-slate-500 dark:text-ink-muted">
                            <span data-line-pack>{packLabel(pricing.weightKg, p?.containerType, perKg)}</span>
                            {safety && <MicroBadge tone={safetyTone(safety)}>{safety}</MicroBadge>}
                            {p?.gwp != null && <MicroBadge>GWP {format.number(p.gwp)}</MicroBadge>}
                          </div>
                          {(pricing.deposit ?? 0) > 0 && <div className="mt-0.5 text-[11.5px] text-emerald-700 dark:text-emerald-400">{tCart("depositEach", { amount: eur(pricing.deposit ?? 0) })}</div>}
                        </div>
                        <div className="flex-none text-right">
                          <div className="text-[14px] font-semibold tabular-nums" data-line-total>{eur(unit * item.qty)}</div>
                          <div className="text-[12px] text-slate-500 tabular-nums dark:text-ink-muted">
                            {item.qty} × {eur(unit)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>

            {/* ── Right: the cart's summary card ── */}
            <aside className="min-w-0 lg:sticky lg:top-[88px] lg:col-span-4" data-checkout-summary>
              <div className={SUMMARY_CARD}>
                <h2 className={EYEBROW}>{tCart("orderSummary")}</h2>
                <QuoteCartBanner className="mt-4" />
                <dl className="m-0 mt-4 flex flex-col gap-2.5 text-[13.5px]">
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-slate-600 dark:text-ink-muted">{tCart("subtotal")} · {tCart("cylinderCountShort", { count })}</dt>
                    <dd className="m-0 font-semibold tabular-nums" data-summary-subtotal>{eur(subtotal)}</dd>
                  </div>
                  {deposit > 0 && (
                    <div className="flex items-baseline justify-between gap-3" data-summary-deposit>
                      <dt className="text-slate-600 dark:text-ink-muted">
                        {tCart("cylinderDeposit")}
                        <span className="ml-1.5 text-[11.5px] text-slate-500 dark:text-ink-muted">· {tCart("depositUnitsShort", { count: depositUnits })}</span>
                      </dt>
                      <dd className="m-0 font-semibold tabular-nums">{eur(deposit)}</dd>
                    </div>
                  )}
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-slate-600 dark:text-ink-muted">{tCart("estimatedShipping")}</dt>
                    <dd className="m-0 text-right font-semibold tabular-nums" data-summary-shipping>
                      {deliverySeparate ? (
                        <span className="font-medium text-amber-800 dark:text-amber-300" data-delivery-separate>{tCart("deliverySeparate")}</span>
                      ) : (
                        eur(shipping)
                      )}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3" data-summary-vat-row={vatPreview.treatment}>
                    <dt className="min-w-0 text-slate-600 dark:text-ink-muted">{VAT_LABEL[vatPreview.treatment]}</dt>
                    <dd className="m-0 flex-none font-semibold tabular-nums" data-summary-vat>{eur(vat)}</dd>
                  </div>
                  <p className="m-0 -mt-1 text-[11.5px] leading-[1.45] text-slate-500 dark:text-ink-muted" data-summary-vat-hint>
                    {vatHint}
                  </p>
                  <div className="flex items-baseline justify-between gap-3" data-summary-payment="bank_transfer">
                    <dt className="text-slate-600 dark:text-ink-muted">{tCart("paymentMethodTitle")}</dt>
                    <dd className="m-0 text-right font-semibold">{t("bankTransferShort")}</dd>
                  </div>
                </dl>
                <div className="mt-4 flex items-baseline justify-between gap-3 border-t border-slate-900/[.08] pt-4 dark:border-white/[.08]">
                  <span className="text-[15px] font-semibold tracking-[-.02em]">{tCart("total")}</span>
                  <span className="text-[28px] font-semibold tracking-[-.04em] tabular-nums" data-summary-total>{eur(total)}</span>
                </div>

                {fgasCleared && (
                  <div className="mt-4">
                    <FgasVerifiedLine fgas={fgas} />
                  </div>
                )}

                <button type="button" disabled={!canPlace} onClick={submitOrder} className={`${PRIMARY} mt-4 text-balance px-4 leading-[1.2]`} data-pay-cta data-pay-locked={addressSelected ? undefined : "true"} title={addressSelected ? undefined : t("adrFormRequiredHint")}>
                  {placing ? <Loader2 size={17} strokeWidth={2.2} className="animate-spin" /> : !addressSelected ? <Lock size={15} strokeWidth={2.2} /> : null}
                  {placing ? t("placing") : t("proformaCta")}
                  {!placing && addressSelected && <ArrowRight size={17} strokeWidth={2.2} />}
                </button>
                {!addressSelected && (
                  <p className="m-0 mt-2.5 text-center text-[12px] text-amber-700 dark:text-amber-400" data-pay-locked-hint>
                    {t("adrFormRequiredHint")}
                  </p>
                )}
                {reassurance.length > 0 && (
                  <p className="m-0 mt-2.5 text-balance text-center text-[12px] font-medium leading-[1.45] text-emerald-800 dark:text-emerald-300" data-checkout-reassurance>
                    <Check size={13} strokeWidth={2.4} className="mr-1 inline-block align-[-2px]" aria-hidden />
                    {reassurance.join(" · ")}
                  </p>
                )}
                <p className="m-0 mt-3 text-center text-[11.5px] leading-[1.5] text-slate-500 dark:text-ink-muted" data-bank-transfer-note>
                  {needsProof || deliverySeparate ? t("reserveNote") : t("bankTransferNote")}
                </p>
                <p className="m-0 mt-2 text-center text-[11.5px] leading-[1.5] text-slate-500 dark:text-ink-muted" data-legal-note>
                  {t("legalNote")}{" "}
                  {/* New tabs: reading the terms must not cost the half-typed order. */}
                  <Link href="/legal/terms" target="_blank" rel="noopener" title={t("opensNewTab")} className="font-medium text-slate-600 underline underline-offset-2 hover:text-blue-700 dark:text-ink-muted dark:hover:text-blue-400" data-legal-terms-link>
                    {tFooter("termsOfService")}
                  </Link>
                  {" · "}
                  <Link href="/shipping" target="_blank" rel="noopener" title={t("opensNewTab")} className="font-medium text-slate-600 underline underline-offset-2 hover:text-blue-700 dark:text-ink-muted dark:hover:text-blue-400" data-shipping-terms-link>
                    {t("shippingTermsLink")}
                  </Link>
                </p>

                <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-900/[.07] pt-3.5 dark:border-white/[.07]" data-checkout-trust-chips>
                  {TRUST.map(({ icon: Icon, short, long }) => (
                    <span key={short} title={tCart(long)} className="flex items-center justify-center gap-1.5 text-center text-[11px] font-medium leading-tight text-slate-500 dark:text-ink-muted">
                      <Icon size={12} strokeWidth={2} className="flex-none text-blue-700 dark:text-blue-400" />
                      {tCart(short)}
                    </span>
                  ))}
                </div>
              </div>

              {/* Not ready to send the form: the freight alone, in three fields. */}
              {deliverySeparate && (
                <p className="m-0 mt-3 flex flex-wrap items-center justify-center gap-x-1.5 px-2 text-center text-[13px] leading-[1.45] text-slate-600 dark:text-ink-muted" data-checkout-quote-alt>
                  {tShip("altPrompt")}
                  <ShippingQuoteButton lines={quoteLines} source="checkout" country={vatCountry} className="inline-flex min-h-10 items-center gap-1.5 font-semibold text-blue-700 underline underline-offset-2 hover:text-blue-800 dark:text-blue-400">
                    <Truck size={14} strokeWidth={2.2} className="flex-none" aria-hidden />
                    {tShip("cta")}
                  </ShippingQuoteButton>
                </p>
              )}

              {helpHref && (
                <div
                  className="mt-3 flex items-start gap-3 rounded-[18px] border border-slate-900/[.07] bg-white/60 px-4 py-3 dark:border-white/[.08] dark:bg-white/[.03]"
                  data-contact-location="checkout_help"
                  data-checkout-help
                >
                  <MessageCircle size={17} strokeWidth={2} className="mt-0.5 flex-none text-[#128C4B] dark:text-emerald-400" aria-hidden />
                  <p className="m-0 min-w-0 text-[12.5px] leading-[1.5] text-slate-600 dark:text-ink-muted">
                    {t("helpTitle")}{" "}
                    <a
                      href={helpHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="whitespace-nowrap font-semibold text-[#0d7a3e] hover:underline dark:text-emerald-300"
                      data-checkout-help-whatsapp
                    >
                      {t("helpCta")} →
                    </a>
                  </p>
                </div>
              )}
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}

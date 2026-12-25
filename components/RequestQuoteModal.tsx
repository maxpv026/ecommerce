"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { CheckCircle2, Clock, FileText, Minus, Plus, X } from "lucide-react";
import { quoteRequestPrefill, requestQuote } from "@/lib/actions/quotes";
import { LOCALE_COUNTRY, MAX_QUOTE_QTY, OPEN_QUOTE_EVENT, QUOTE_DELIVERY_COUNTRIES, type OpenQuoteDetail, type QuoteRequestProduct } from "@/lib/quoteRequest";
import { leadTimeOf } from "@/lib/waitlist";
import { usePackLabel } from "@/lib/hooks/usePackLabel";
import { keepUnits } from "@/lib/keepUnits";
import { ADS_SEND_TO, sendAdsConversion } from "@/lib/adsConversions";
import { trackEvent } from "@/lib/analytics";
import { sizeLabel } from "@/lib/productFamily";
import Select from "./ui/Select";

/**
 * The B2B quote request for a product that isn't on the shelf ("Available
 * on order · 14+ days"). Mounted once (app/[locale]/layout); every "Request
 * quote" button opens it through openQuoteRequest (lib/quoteRequest), so
 * cards, the product page, favourites, the home sections and the chat all
 * share one form.
 *
 * Phones get a bottom sheet (thumb reach, keyboard-friendly scrolling);
 * md and up a centred dialog. Esc and the backdrop close it; the page
 * behind doesn't scroll while it's open.
 *
 * The buyer's contact block is remembered in this browser only (a
 * convenience: the next gas they ask about is one tap), and a signed-in
 * buyer's is pre-filled from their account.
 */

const EASE = [0.16, 1, 0.3, 1] as const;
const CONTACT_KEY = "quote_request_contact";

interface Contact {
  companyName: string;
  email: string;
  phone: string;
  country: string;
  vatNumber: string;
}

const EMPTY: Contact = { companyName: "", email: "", phone: "", country: "", vatNumber: "" };

function readSavedContact(): Partial<Contact> {
  try {
    const raw = window.localStorage.getItem(CONTACT_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Partial<Contact> = {};
    for (const k of Object.keys(EMPTY) as (keyof Contact)[]) {
      const v = (parsed as Record<string, unknown>)[k];
      if (typeof v === "string") out[k] = v.slice(0, 200);
    }
    return out;
  } catch {
    return {};
  }
}

function saveContact(contact: Contact) {
  try {
    window.localStorage.setItem(CONTACT_KEY, JSON.stringify(contact));
  } catch {
    // Storage blocked: nothing to remember, nothing broken.
  }
}

export default function RequestQuoteModal() {
  const [detail, setDetail] = useState<(OpenQuoteDetail & { key: number }) | null>(null);

  useEffect(() => {
    const open = (e: Event) => {
      const d = (e as CustomEvent<OpenQuoteDetail>).detail;
      if (d?.product) setDetail({ ...d, key: Date.now() });
    };
    window.addEventListener(OPEN_QUOTE_EVENT, open);
    return () => window.removeEventListener(OPEN_QUOTE_EVENT, open);
  }, []);

  // Mounted only while open, so every opening starts from a fresh form.
  return (
    <AnimatePresence>
      {detail && <QuoteDialog key={detail.key} product={detail.product} initialQty={detail.qty ?? 1} onClose={() => setDetail(null)} />}
    </AnimatePresence>
  );
}

function QuoteDialog({ product, initialQty, onClose }: { product: QuoteRequestProduct; initialQty: number; onClose: () => void }) {
  const t = useTranslations("QuoteRequest");
  const tProducts = useTranslations("Products");
  const locale = useLocale();
  const format = useFormatter();
  const pack = usePackLabel();
  const ids = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  const [qty, setQty] = useState(Math.min(MAX_QUOTE_QTY, Math.max(1, initialQty)));
  // Mounted only on the client (after a click), so reading storage here can't mismatch a server render.
  const [saved] = useState(readSavedContact);
  const [contact, setContact] = useState<Contact>(() => ({
    ...EMPTY,
    country: LOCALE_COUNTRY[locale] ?? "",
    ...Object.fromEntries(Object.entries(saved).filter(([, v]) => v)),
  }));
  const [comment, setComment] = useState("");
  const [website, setWebsite] = useState("");
  const [invalid, setInvalid] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reference, setReference] = useState<string | null>(null);
  const [pending, startSubmit] = useTransition();

  const eur = (n: number) => format.number(n, { style: "currency", currency: "EUR" });
  const priced = product.pricePerKg > 0;
  const estimate = priced ? product.cylinderPrice * qty : null;

  // Pre-fill: what this browser remembers (above), then the signed-in
  // account's own block for whatever is still empty — never over what the
  // buyer has typed meanwhile.
  useEffect(() => {
    let live = true;
    quoteRequestPrefill()
      .then((account) => {
        if (!live || !account) return;
        setContact((c) => {
          const next = { ...c };
          for (const k of Object.keys(EMPTY) as (keyof Contact)[]) {
            if (!saved[k] && account[k] && (!c[k] || (k === "country" && c[k] === (LOCALE_COUNTRY[locale] ?? "")))) next[k] = account[k];
          }
          return next;
        });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [saved, locale]);

  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  const countryNames = (() => {
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames([locale], { type: "region" });
    } catch {
      names = null;
    }
    return QUOTE_DELIVERY_COUNTRIES.map((code) => ({ code, name: names?.of(code) ?? code })).sort((a, b) => a.name.localeCompare(b.name, locale));
  })();

  const set = (k: keyof Contact) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const value = e.target.value;
    setContact((c) => ({ ...c, [k]: value }));
    setInvalid((f) => f.filter((x) => x !== k));
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pending) return;
    setError(null);
    startSubmit(async () => {
      const result = await requestQuote({
        productId: product.id,
        quantity: qty,
        companyName: contact.companyName,
        email: contact.email,
        phone: contact.phone,
        country: contact.country,
        vatNumber: contact.vatNumber || undefined,
        comment: comment || undefined,
        locale,
        website: website || undefined,
      }).catch(() => ({ ok: false as const, code: "FAILED" as const, fields: undefined }));
      if (result.ok) {
        saveContact(contact);
        setReference(result.reference);
        trackEvent("generate_lead", {
          currency: "EUR",
          value: estimate ?? 0,
          items: [
            {
              item_id: product.sku,
              item_name: product.name,
              // Same pack label as view_item / add_to_cart (StoreProduct.weightLabel).
              ...(product.pricedPerKg ? { item_variant: sizeLabel(product.weightKg, product.containerType) } : {}),
              price: priced ? product.cylinderPrice : 0,
              quantity: qty,
            },
          ],
        });
        // Google Ads "Quote Request 14+ Days (Secondary)". Skipped when the
        // honeypot field is filled: the server answers bots with a fake success.
        if (!website) sendAdsConversion(ADS_SEND_TO.quoteRequest, { value: estimate ?? 0, transactionId: result.reference });
        return;
      }
      if (result.code === "INVALID_INPUT") {
        setInvalid(result.fields ?? []);
        setError(t("errorInvalid"));
      } else setError(result.code === "RATE_LIMITED" ? t("errorRateLimited") : t("errorGeneric"));
    });
  };

  const field = "h-11 w-full rounded-[12px] border bg-white px-3 text-[14px] text-slate-900 transition-colors placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:bg-white/[.04] dark:text-slate-50 dark:placeholder:text-slate-500";
  const fieldTone = (k: string) => (invalid.includes(k) ? "border-red-500 dark:border-red-400" : "border-slate-900/[.14] dark:border-white/[.14]");
  const label = "mb-1 block text-[12px] font-semibold text-slate-700 dark:text-slate-200";
  const optional = <span className="font-normal text-slate-400 dark:text-ink-muted"> · {t("optional")}</span>;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.2 } }}
      transition={{ duration: 0.25 }}
      className="fixed inset-0 z-[120] flex items-end justify-center bg-[#090A0C]/70 backdrop-blur-sm md:items-center md:p-4"
      onClick={onClose}
      data-quote-backdrop
    >
      <motion.div
        ref={panelRef}
        tabIndex={-1}
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 24, transition: { duration: 0.2 } }}
        transition={{ duration: 0.4, ease: EASE }}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${ids}-title`}
        // Contact details are typed and echoed here: Clarity must never record them.
        data-clarity-mask="true"
        data-quote-modal={product.sku}
        onClick={(e) => e.stopPropagation()}
        className="relative max-h-[92dvh] w-full overflow-y-auto overscroll-contain rounded-t-[24px] bg-white px-5 pb-[calc(20px+env(safe-area-inset-bottom))] pt-5 shadow-[0_-20px_60px_-30px_rgba(2,4,10,.6)] focus:outline-none md:max-h-[calc(100dvh-32px)] md:w-[540px] md:rounded-[24px] md:p-7 md:shadow-[0_40px_120px_-30px_rgba(4,10,25,.75)] dark:bg-[#141518]"
      >
        {/* Grab handle: tells a phone user this is a sheet. */}
        <span aria-hidden className="mx-auto -mt-1.5 mb-3 block h-1 w-10 rounded-full bg-slate-900/[.12] md:hidden dark:bg-white/[.16]" />
        <button
          type="button"
          onClick={onClose}
          aria-label={t("close")}
          data-quote-close
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-slate-900/5 text-slate-600 transition-colors hover:bg-slate-900/[.1] dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
        >
          <X size={15} strokeWidth={2} />
        </button>

        {reference ? (
          <div className="flex flex-col items-center px-2 pb-2 pt-4 text-center" data-quote-success role="status">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/[.12] text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 size={26} strokeWidth={2} />
            </span>
            <h2 id={`${ids}-title`} className="m-0 mt-4 text-[20px] font-semibold tracking-[-.03em]">
              {t("successTitle")}
            </h2>
            <p className="m-0 mt-1.5 font-mono text-[13px] text-slate-500 dark:text-ink-muted" data-quote-reference>
              {reference}
            </p>
            <p className="m-0 mt-3 max-w-[380px] text-[13.5px] leading-[1.55] text-slate-600 dark:text-slate-300">{t("successBody", { email: contact.email.trim().toLowerCase() })}</p>
            <button type="button" onClick={onClose} className="mt-6 h-11 w-full max-w-[280px] rounded-[14px] bg-slate-900 text-[14px] font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200" data-quote-done>
              {t("done")}
            </button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate>
            <div className="flex items-start gap-3 pr-9">
              <span className="flex h-10 w-10 flex-none items-center justify-center rounded-[12px] bg-blue-700 text-white">
                <FileText size={18} strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <h2 id={`${ids}-title`} className="m-0 text-[18px] font-semibold leading-[1.25] tracking-[-.03em]">
                  {t("title")}
                </h2>
                <p className="m-0 mt-0.5 text-[12.5px] text-slate-500 dark:text-ink-muted">{t("subtitle")}</p>
              </div>
            </div>

            {/* What is being asked about — pre-filled from where the button was. */}
            <div className="mt-4 rounded-[16px] border border-slate-900/[.08] bg-slate-50 p-3.5 dark:border-white/[.08] dark:bg-white/[.03]" data-quote-product>
              <div className="text-[14px] font-semibold leading-[1.3] tracking-[-.02em]">{keepUnits(product.name)}</div>
              <div className="mt-0.5 text-[12px] text-slate-500 dark:text-ink-muted">
                <span className="whitespace-nowrap">{pack(product.weightKg, product.containerType, product.pricedPerKg)}</span> · {t("sku")} <span className="font-mono" data-quote-sku>{product.sku}</span>
              </div>
              <div className="mt-3 flex items-end justify-between gap-3">
                <div>
                  <span className={label} id={`${ids}-qty`}>
                    {t("quantity")}
                  </span>
                  <div className="flex h-10 items-center gap-0.5 rounded-[12px] border border-slate-900/[.1] bg-white px-0.5 dark:border-white/[.12] dark:bg-white/[.04]" role="group" aria-labelledby={`${ids}-qty`}>
                    <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label={t("qtyDecrease")} className="flex h-9 w-9 items-center justify-center rounded-[10px] text-slate-600 hover:bg-slate-900/[.05] dark:text-slate-300 dark:hover:bg-white/10">
                      <Minus size={14} strokeWidth={2.2} />
                    </button>
                    <input
                      value={qty}
                      onChange={(e) => setQty(Math.min(MAX_QUOTE_QTY, Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1)))}
                      inputMode="numeric"
                      aria-label={t("quantity")}
                      data-quote-qty
                      className="w-[44px] bg-transparent text-center text-[15px] font-semibold tabular-nums focus:outline-none"
                    />
                    <button type="button" onClick={() => setQty((q) => Math.min(MAX_QUOTE_QTY, q + 1))} aria-label={t("qtyIncrease")} className="flex h-9 w-9 items-center justify-center rounded-[10px] text-slate-600 hover:bg-slate-900/[.05] dark:text-slate-300 dark:hover:bg-white/10">
                      <Plus size={14} strokeWidth={2.2} />
                    </button>
                  </div>
                </div>
                <div className="min-w-0 text-right">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-ink-muted">{t("estimatedTotal")}</div>
                  <div className="whitespace-nowrap text-[20px] font-semibold leading-tight tracking-[-.03em] tabular-nums" data-quote-estimate>
                    {estimate !== null ? eur(estimate) : tProducts("priceOnRequest")}
                  </div>
                  {estimate !== null && <div className="text-[11px] text-slate-500 dark:text-ink-muted">{product.priceEstimated ? t("estimateNoteMarket") : t("estimateNote")}</div>}
                </div>
              </div>
            </div>

            <p className="m-0 mt-3 flex items-start gap-2 rounded-[14px] border border-sky-500/25 bg-sky-500/[.07] px-3 py-2.5 text-[12.5px] font-medium leading-[1.45] text-sky-900 dark:text-sky-200" data-quote-lead-time>
              <Clock size={15} strokeWidth={2.2} className="mt-px flex-none" />
              {t("leadTime", { days: leadTimeOf(product) })}
            </p>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor={`${ids}-company`} className={label}>
                  {t("company")}
                </label>
                <input id={`${ids}-company`} name="organization" autoComplete="organization" required value={contact.companyName} onChange={set("companyName")} aria-invalid={invalid.includes("companyName")} className={`${field} ${fieldTone("companyName")}`} data-quote-field="companyName" />
              </div>
              <div>
                <label htmlFor={`${ids}-email`} className={label}>
                  {t("email")}
                </label>
                <input id={`${ids}-email`} type="email" name="email" autoComplete="email" inputMode="email" required value={contact.email} onChange={set("email")} aria-invalid={invalid.includes("email")} className={`${field} ${fieldTone("email")}`} data-quote-field="email" />
              </div>
              <div>
                <label htmlFor={`${ids}-phone`} className={label}>
                  {t("phone")}
                </label>
                <input id={`${ids}-phone`} type="tel" name="tel" autoComplete="tel" inputMode="tel" required placeholder="+49 …" value={contact.phone} onChange={set("phone")} aria-invalid={invalid.includes("phone")} className={`${field} ${fieldTone("phone")}`} data-quote-field="phone" />
              </div>
              <div>
                <label htmlFor={`${ids}-country`} className={label}>
                  {t("country")}
                </label>
                <Select id={`${ids}-country`} name="country" autoComplete="country" required value={contact.country} onChange={set("country")} aria-invalid={invalid.includes("country")} className={`${field} ${fieldTone("country")}`} data-quote-field="country">
                  <option value="" disabled>
                    {t("countryPlaceholder")}
                  </option>
                  {countryNames.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label htmlFor={`${ids}-vat`} className={label}>
                  {t("vat")}
                  {optional}
                </label>
                <input id={`${ids}-vat`} name="vat" autoComplete="off" placeholder="DE123456789" value={contact.vatNumber} onChange={set("vatNumber")} aria-invalid={invalid.includes("vatNumber")} className={`${field} ${fieldTone("vatNumber")}`} data-quote-field="vatNumber" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor={`${ids}-comment`} className={label}>
                  {t("comment")}
                  {optional}
                </label>
                <textarea
                  id={`${ids}-comment`}
                  rows={2}
                  maxLength={1000}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={t("commentPlaceholder")}
                  className={`${field} ${fieldTone("comment")} h-auto min-h-[64px] resize-y py-2.5`}
                  data-quote-field="comment"
                />
              </div>
              {/* Honeypot: off-screen and out of the tab order; people never fill it. */}
              <input type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />
            </div>

            {error && (
              <p role="alert" className="m-0 mt-3 text-[12.5px] font-medium text-red-600 dark:text-red-400" data-quote-error>
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={pending}
              data-quote-submit
              className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-blue-700 text-[15px] font-semibold text-white shadow-[0_18px_38px_-18px_var(--glow-700)] transition-colors hover:bg-blue-800 disabled:cursor-wait disabled:opacity-70"
            >
              {pending ? t("sending") : t("submit")}
            </button>
            <p className="m-0 mt-2.5 text-center text-[11.5px] leading-[1.45] text-slate-500 dark:text-ink-muted">{t("privacy")}</p>
          </form>
        )}
      </motion.div>
    </motion.div>
  );
}

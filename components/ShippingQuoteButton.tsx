"use client";

import { useCallback, useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, MessageCircle, Minus, Plus, Truck, X } from "lucide-react";
import ModalPortal from "@/components/ui/ModalPortal";
import { requestShippingQuote } from "@/lib/actions/quotes";
import { MAX_QUOTE_QTY, QUOTE_DELIVERY_COUNTRIES } from "@/lib/quoteRequest";
import { isPostalCode, linesText, parseContact, type ShippingQuoteLine, type ShippingQuoteSource } from "@/lib/shippingQuote";
import { countryName } from "@/lib/countries";
import { trackShippingQuote } from "@/lib/adsConversions";
import { adminWhatsAppLink, hasAdminWhatsApp } from "@/lib/whatsapp";
import { useVisitorCountry } from "@/lib/hooks/useVisitorCountry";
import Select from "./ui/Select";

/**
 * "Get exact ADR shipping quote" — three fields (country + postal code,
 * quantity, email or phone) for a buyer who wants to know the freight before
 * ordering. Used on the product page, in the cart and at checkout; the
 * button's look is the caller's. The dialog lives in <body> above the phone's
 * dock (ModalPortal): a bottom sheet on phones, a centred card from md up.
 */
export default function ShippingQuoteButton({
  lines,
  source,
  minQty = 1,
  country,
  className,
  children,
}: {
  lines: ShippingQuoteLine[];
  source: ShippingQuoteSource;
  /** Volume requests open with at least this many. */
  minQty?: number;
  /** Already chosen on the page (checkout); else the visitor's likely country. */
  country?: string | null;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  if (lines.length === 0) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className} aria-haspopup="dialog" data-shipping-quote-open={source}>
        {children}
      </button>
      <ModalPortal>
        <AnimatePresence>
          {open && <ShippingQuoteDialog lines={lines.map((l) => ({ ...l, qty: Math.max(minQty, l.qty) }))} source={source} country={country ?? null} onClose={close} />}
        </AnimatePresence>
      </ModalPortal>
    </>
  );
}

const FIELD =
  "h-12 w-full rounded-[12px] border bg-white px-3.5 text-[16px] text-slate-900 transition-colors placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:bg-white/[.04] dark:text-slate-50 dark:placeholder:text-slate-400";
const LABEL = "mb-1.5 block text-[13px] font-semibold text-slate-700 dark:text-slate-200";

function ShippingQuoteDialog({ lines: initialLines, source, country: presetCountry, onClose }: { lines: ShippingQuoteLine[]; source: ShippingQuoteSource; country: string | null; onClose: () => void }) {
  const t = useTranslations("ShippingQuote");
  const tQuote = useTranslations("QuoteRequest");
  const locale = useLocale();
  const visitorCountry = useVisitorCountry();
  const ids = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState(initialLines);
  const [country, setCountry] = useState(presetCountry ?? visitorCountry ?? "");
  const [postalCode, setPostalCode] = useState("");
  const [contact, setContact] = useState("");
  const [website, setWebsite] = useState("");
  const [invalid, setInvalid] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reference, setReference] = useState<string | null>(null);
  const [pending, startSubmit] = useTransition();

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose();
      if (e.key !== "Tab" || !panelRef.current) return;
      // Keep the focus inside while the dialog is open.
      const stops = [...panelRef.current.querySelectorAll<HTMLElement>("a[href],button:not([disabled]),input:not([tabindex='-1']),select")];
      const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
      if (document.activeElement === edge || (e.shiftKey && document.activeElement === panelRef.current)) {
        e.preventDefault();
        (e.shiftKey ? stops[stops.length - 1] : stops[0])?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      opener?.focus({ preventScroll: true });
    };
  }, [onClose]);

  const setQty = (sku: string, next: (qty: number) => number) =>
    setLines((all) => all.map((l) => (l.sku === sku ? { ...l, qty: Math.min(MAX_QUOTE_QTY, Math.max(1, next(l.qty))) } : l)));
  const clear = (field: string) => setInvalid((f) => f.filter((x) => x !== field));
  const tone = (field: string) => (invalid.includes(field) ? "border-red-500 dark:border-red-400" : "border-slate-900/[.16] dark:border-white/[.16]");
  const countries = QUOTE_DELIVERY_COUNTRIES.map((code) => ({ code, name: countryName(code, locale) })).sort((a, b) => a.name.localeCompare(b.name, locale));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pending) return;
    const bad = [!country && "country", !isPostalCode(postalCode) && "postalCode", !parseContact(contact) && "contact"].filter((f): f is string => Boolean(f));
    setInvalid(bad);
    setError(bad.length ? t("errorFields") : null);
    if (bad.length) {
      panelRef.current?.querySelector<HTMLElement>(`[data-shipping-quote-field="${bad[0]}"]`)?.focus();
      return;
    }
    startSubmit(async () => {
      const result = await requestShippingQuote({
        items: lines.map((l) => ({ sku: l.sku, qty: l.qty })),
        country,
        postalCode,
        contact,
        source,
        locale,
        website: website || undefined,
      }).catch(() => ({ ok: false as const, code: "FAILED" as const, fields: undefined }));
      if (result.ok) {
        setReference(result.reference);
        // A filled honeypot gets a fake success from the server: not a lead.
        if (!website) trackShippingQuote({ location: source, country, quantity: lines.reduce((n, l) => n + l.qty, 0), skus: lines.map((l) => l.sku) });
        return;
      }
      if (result.code === "INVALID_INPUT") {
        setInvalid(result.fields ?? []);
        setError(t("errorFields"));
      } else setError(result.code === "RATE_LIMITED" ? tQuote("errorRateLimited") : tQuote("errorGeneric"));
    });
  };

  const waHref = hasAdminWhatsApp() ? adminWhatsAppLink(country ? t("waMessage", { items: linesText(lines), country: countryName(country, locale) }) : t("waMessageNoCountry", { items: linesText(lines) })) : null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.2 } }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-[120] flex items-end justify-center bg-[#090A0C]/70 backdrop-blur-sm md:items-center md:p-4"
      onClick={onClose}
      data-shipping-quote-backdrop
    >
      <motion.div
        ref={panelRef}
        tabIndex={-1}
        initial={{ opacity: 0, y: 32 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 24, transition: { duration: 0.2 } }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${ids}-title`}
        onClick={(e) => e.stopPropagation()}
        // Everything typed or echoed here is contact data: Clarity must never record it.
        data-clarity-mask="true"
        data-shipping-quote={source}
        className="relative max-h-[92dvh] w-full overflow-y-auto overscroll-contain rounded-t-[24px] bg-white px-5 pb-[calc(20px+env(safe-area-inset-bottom))] pt-5 text-slate-900 shadow-[0_-20px_60px_-30px_rgba(2,4,10,.6)] focus:outline-none md:max-h-[calc(100dvh-32px)] md:w-[460px] md:rounded-[24px] md:p-7 md:shadow-[0_40px_120px_-30px_rgba(4,10,25,.75)] dark:bg-[#141518] dark:text-slate-50"
      >
        <span aria-hidden className="mx-auto -mt-1.5 mb-3 block h-1 w-10 rounded-full bg-slate-900/[.12] md:hidden dark:bg-white/[.16]" />
        <button type="button" onClick={onClose} aria-label={tQuote("close")} data-shipping-quote-close className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-slate-900/5 text-slate-600 transition-colors hover:bg-slate-900/[.1] dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10">
          <X size={16} strokeWidth={2} />
        </button>

        {reference ? (
          <div className="flex flex-col items-center px-2 pb-2 pt-4 text-center" data-shipping-quote-success role="status">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/[.12] text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 size={26} strokeWidth={2} />
            </span>
            <h2 id={`${ids}-title`} className="m-0 mt-4 text-[20px] font-semibold tracking-[-.03em]">{t("successTitle")}</h2>
            <p className="m-0 mt-1.5 font-mono text-[13px] text-slate-500 dark:text-ink-muted">{reference}</p>
            <p className="m-0 mt-3 max-w-[360px] text-[14px] leading-[1.55] text-slate-600 dark:text-slate-300">{t("successBody", { contact: contact.trim() })}</p>
            <button type="button" onClick={onClose} className="mt-6 h-12 w-full max-w-[280px] rounded-[14px] bg-slate-900 text-[14px] font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200">
              {tQuote("done")}
            </button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate>
            <div className="flex items-start gap-3 pr-10">
              <span className="flex h-10 w-10 flex-none items-center justify-center rounded-[12px] bg-blue-700 text-white">
                <Truck size={18} strokeWidth={2} aria-hidden />
              </span>
              <div className="min-w-0">
                <h2 id={`${ids}-title`} className="m-0 text-balance text-[18px] font-semibold leading-[1.25] tracking-[-.03em]">{t("title")}</h2>
                <p className="m-0 mt-1 text-[13px] leading-[1.45] text-slate-500 dark:text-ink-muted">{t("subtitle")}</p>
              </div>
            </div>

            <div className="mt-5 grid gap-4">
              {/* 1 · Where to */}
              <div className="grid grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-2.5">
                <label className="block min-w-0">
                  <span className={LABEL}>{t("country")}</span>
                  <Select value={country} onChange={(e) => { setCountry(e.target.value); clear("country"); }} autoComplete="country" aria-invalid={invalid.includes("country")} className={`${FIELD} ${tone("country")}`} data-shipping-quote-field="country" data-clarity-mask="true">
                    <option value="" disabled>{tQuote("countryPlaceholder")}</option>
                    {countries.map((c) => (
                      <option key={c.code} value={c.code}>{c.name}</option>
                    ))}
                  </Select>
                </label>
                <label className="block min-w-0">
                  <span className={LABEL}>{t("postalCode")}</span>
                  <input value={postalCode} onChange={(e) => { setPostalCode(e.target.value.slice(0, 11)); clear("postalCode"); }} autoComplete="postal-code" aria-invalid={invalid.includes("postalCode")} className={`${FIELD} ${tone("postalCode")}`} data-shipping-quote-field="postalCode" data-clarity-mask="true" />
                </label>
              </div>

              {/* 2 · How many */}
              <div role="group" aria-labelledby={`${ids}-qty`}>
                <span className={LABEL} id={`${ids}-qty`}>{t("quantity")}</span>
                <div className="grid gap-2">
                  {lines.map((l) => (
                    <div key={l.sku} className="flex items-center justify-between gap-3 rounded-[12px] border border-slate-900/[.16] py-0.5 pl-3.5 pr-0.5 dark:border-white/[.16]">
                      <span className="min-w-0 truncate text-[15px] font-medium">{l.label}</span>
                      <span className="flex flex-none items-center">
                        <button type="button" onClick={() => setQty(l.sku, (q) => q - 1)} aria-label={tQuote("qtyDecrease")} className="flex h-11 w-11 items-center justify-center rounded-[10px] text-slate-600 hover:bg-slate-900/[.05] dark:text-slate-300 dark:hover:bg-white/10">
                          <Minus size={15} strokeWidth={2.2} />
                        </button>
                        <input value={l.qty} onChange={(e) => setQty(l.sku, () => Number(e.target.value.replace(/\D/g, "")) || 1)} inputMode="numeric" aria-label={`${t("quantity")}: ${l.label}`} className="h-11 w-[44px] bg-transparent text-center text-[16px] font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-600/40" data-shipping-quote-qty={l.sku} />
                        <button type="button" onClick={() => setQty(l.sku, (q) => q + 1)} aria-label={tQuote("qtyIncrease")} className="flex h-11 w-11 items-center justify-center rounded-[10px] text-slate-600 hover:bg-slate-900/[.05] dark:text-slate-300 dark:hover:bg-white/10">
                          <Plus size={15} strokeWidth={2.2} />
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* 3 · Where the answer goes */}
              <label className="block">
                <span className={LABEL}>{t("contact")}</span>
                <input value={contact} onChange={(e) => { setContact(e.target.value.slice(0, 254)); clear("contact"); }} autoComplete="email" autoCapitalize="none" spellCheck={false} aria-invalid={invalid.includes("contact")} className={`${FIELD} ${tone("contact")}`} data-shipping-quote-field="contact" data-clarity-mask="true" />
              </label>
              {/* Honeypot: off-screen and out of the tab order; people never fill it. */}
              <input type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />
            </div>

            {error && <p role="alert" className="m-0 mt-3 text-[13px] font-medium text-red-700 dark:text-red-400" data-shipping-quote-error>{error}</p>}

            <button type="submit" disabled={pending} data-shipping-quote-submit className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-blue-700 px-4 text-[15px] font-semibold text-white shadow-[0_18px_38px_-18px_var(--glow-700)] transition-colors hover:bg-blue-800 disabled:cursor-wait disabled:opacity-70">
              {pending ? tQuote("sending") : t("submit")}
            </button>
            {waHref && (
              <div data-contact-location="shipping_quote" className="mt-2.5">
                <a href={waHref} target="_blank" rel="noopener noreferrer" className="flex min-h-11 w-full items-center justify-center gap-2 rounded-[14px] px-4 text-[14px] font-semibold text-[#0d7a3e] hover:bg-[#128C4B]/[.06] dark:text-emerald-300 dark:hover:bg-emerald-400/[.08]" data-shipping-quote-whatsapp>
                  <MessageCircle size={16} strokeWidth={2.2} aria-hidden />
                  {t("orWhatsapp")}
                </a>
              </div>
            )}
            <p className="m-0 mt-2 text-center text-[12px] leading-[1.45] text-slate-500 dark:text-ink-muted">{tQuote("privacy")}</p>
          </form>
        )}
      </motion.div>
    </motion.div>
  );
}

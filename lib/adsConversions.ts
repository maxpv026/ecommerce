/**
 * Google Ads conversion actions for account AW-18597677644.
 *
 * `purchase` (B2B Purchase) is the ONLY Primary action — the one bidding
 * optimises for. The funnel steps below it are Secondary actions
 * ("not used for bidding optimization"): they only show up in the
 * "All conversions" column, so the full B2B funnel can be read per keyword
 * without changing what Smart Bidding chases. Keep them Secondary in
 * Google Ads → Goals → Conversions.
 */
import { cartItem, flushGa4, itemsValue, sendGa4Event, trackEvent } from "@/lib/analytics";
import { readConsent } from "@/lib/consent";
import { metaTrack } from "@/lib/consentTags";

/** The Google tag (gtag.js) for the Ads account; loaded by components/analytics/GoogleTagManager. */
export const ADS_TAG_ID = "AW-18597677644";

export const ADS_SEND_TO = {
  purchase: "AW-18597677644/LZviCJSzl8AdEMyUiKRF",
  addToCart: "AW-18597677644/XB1VCMXHrcEdEMyUiKRF",
  beginCheckout: "AW-18597677644/4obxCMjHrcEdEMyUiKRF",
  quoteRequest: "AW-18597677644/fThqCMvHrcEdEMyUiKRF",
} as const;

type GtagWindow = Window & { gtag?: (...args: unknown[]) => void };

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Reports a Google Ads conversion through the gtag() bootstrapped in <head>
 * (components/analytics/GoogleTagManager). A no-op on the server and when the
 * tag isn't on the page (preview / local); never throws — tracking must not
 * break add-to-cart, checkout or the quote form. Values are EUR, net of VAT.
 */
export function sendAdsConversion(sendTo: string, { value, transactionId }: { value: number; transactionId?: string }): void {
  if (typeof window === "undefined") return;
  const w = window as GtagWindow;
  if (typeof w.gtag !== "function") return;
  try {
    w.gtag("event", "conversion", {
      send_to: sendTo,
      value: Number.isFinite(value) ? Number(round2(value)) : 0,
      currency: "EUR",
      ...(transactionId ? { transaction_id: String(transactionId) } : {}),
    });
  } catch {
    // Analytics must never break the shop.
  }
}

/**
 * Secondary Ads conversions for B2B micro-interactions. Null = no action in
 * Google Ads, and the helpers below only send their GA4 events (lib/analytics
 * sendGa4Event, GA4 only).
 *
 * contactClick — "B2B Contact Click (WhatsApp)": Secondary, category Contact,
 * count One. Always sent with an explicit value 0 + EUR: Google Ads has no
 * "don't use a value" any more and books €1 when the value is left out.
 * Keep both Secondary (observation only).
 */
export const ADS_MICRO_SEND_TO: { contactClick: string | null; sdsDownload: string | null } = {
  contactClick: "AW-18597677644/fCXjCM6DucodEMyUiKRF",
  sdsDownload: null,
};

/** Short, stable key (djb2) — keeps sessionStorage keys small. */
function hashKey(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export interface CheckoutBasketLine {
  sku: string;
  name: string;
  variant?: string;
  pricePerKg: number;
  weightKg: number;
  qty: number;
}

/**
 * GA4 `begin_checkout` + Google Ads "Begin Checkout (Secondary)", fired from
 * a checkout CTA click (cart page, F-Gas modal) — only call it when checkout
 * isn't blocked. Once per basket per tab session: the sessionStorage key is
 * the sorted SKUs × quantities + net total (+ quote id), so repeated clicks
 * on the same basket don't count again, while a changed basket does.
 * `valueNet` = the basket's net total (ex VAT: gas + deposit + shipping), the
 * same basis as the B2B Purchase conversion.
 */
export function trackBeginCheckout(lines: CheckoutBasketLine[], { valueNet, quoteId }: { valueNet: number; quoteId?: string | null }): void {
  if (typeof window === "undefined" || lines.length === 0) return;
  const basket = lines.map((l) => `${l.sku}x${l.qty}`).sort().join(",");
  const dedupeKey = `gads_begin_checkout_${hashKey(`${quoteId ?? "cart"}:${basket}:${round2(valueNet)}`)}`;
  try {
    if (window.sessionStorage.getItem(dedupeKey)) return;
    window.sessionStorage.setItem(dedupeKey, "1");
  } catch {
    // Storage blocked: still report this click.
  }
  const items = lines.map((l) => cartItem(l, l.qty));
  trackEvent("begin_checkout", { currency: "EUR", value: itemsValue(items), items });
  sendAdsConversion(ADS_SEND_TO.beginCheckout, { value: Number(valueNet) });
}

export type ContactMethod = "whatsapp" | "email" | "phone";

/**
 * One contact click (components/analytics/B2BClickTracker — every mailto: /
 * tel: / WhatsApp link): GA4 `b2b_contact_click`, the Ads "B2B Contact Click"
 * action once ADS_MICRO_SEND_TO.contactClick is set, and Meta `Contact` when
 * the Pixel is on and the visitor accepted cookies.
 *
 * WhatsApp and phone links hand over to another app, so GA4's queue is
 * flushed at once (lib/analytics flushGa4); the Ads hit is never batched. The
 * link itself is never delayed: a held-back window.open is a blocked popup.
 */
export function trackContactClick(contactMethod: ContactMethod, location: string): void {
  sendGa4Event("b2b_contact_click", { contact_method: contactMethod, location });
  if (contactMethod !== "email" && readConsent()?.analytics) flushGa4();
  if (ADS_MICRO_SEND_TO.contactClick) sendAdsConversion(ADS_MICRO_SEND_TO.contactClick, { value: 0 });
  metaTrack("Contact", { contact_method: contactMethod, location });
}

/**
 * A shipping quote request that reached us (components/ShippingQuoteButton):
 * GA4 `b2b_quote_request` and the Ads contact action, always value 0. What
 * leaves the browser is up to Consent Mode, like every other event here. No
 * contact detail or postal code is sent.
 */
export function trackShippingQuote({ location, country, quantity, skus }: { location: string; country: string; quantity: number; skus: string[] }): void {
  sendGa4Event("b2b_quote_request", { location, country, quantity, item_id: skus.join(",") });
  if (ADS_MICRO_SEND_TO.contactClick) sendAdsConversion(ADS_MICRO_SEND_TO.contactClick, { value: 0 });
}

export type ComplianceDocumentType = "sds" | "coa";

/** GA4 `sds_download` for a Safety Data Sheet or Certificate of Analysis (+ the Ads action once set). */
export function trackSdsDownload({ sku, documentType }: { sku?: string; documentType: ComplianceDocumentType }): void {
  sendGa4Event("sds_download", { document_type: documentType, ...(sku ? { sku } : {}) });
  if (ADS_MICRO_SEND_TO.sdsDownload) sendAdsConversion(ADS_MICRO_SEND_TO.sdsDownload, { value: 0 });
}

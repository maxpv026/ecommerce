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
import { cartItem, itemsValue, trackEvent } from "@/lib/analytics";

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
 * Secondary Ads conversions for B2B micro-interactions. No matching actions
 * exist in Google Ads yet, so these are null and the helpers below only push
 * their GA4 events. Once a Secondary action is created, put its
 * "AW-18597677644/<label>" here — keep it Secondary (observation only).
 */
export const ADS_MICRO_SEND_TO: { contactClick: string | null; sdsDownload: string | null } = {
  contactClick: null,
  sdsDownload: null,
};

type DataLayerWindow = Window & { dataLayer?: unknown[] };

/**
 * A GA4 event in the dataLayer object format the GTM container's triggers
 * read (see lib/analytics). No-op on the server or before the dataLayer
 * bootstrap exists; never throws.
 */
function pushGa4Event(event: string, params: Record<string, string>): void {
  if (typeof window === "undefined") return;
  const dataLayer = (window as DataLayerWindow).dataLayer;
  if (!Array.isArray(dataLayer)) return;
  try {
    dataLayer.push({ event, ...params });
  } catch {
    // Analytics must never break the shop.
  }
}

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

/** GA4 `b2b_contact_click` (+ the Ads action once ADS_MICRO_SEND_TO.contactClick is set). */
export function trackContactClick(contactMethod: ContactMethod, location: string): void {
  pushGa4Event("b2b_contact_click", { contact_method: contactMethod, location });
  if (ADS_MICRO_SEND_TO.contactClick) sendAdsConversion(ADS_MICRO_SEND_TO.contactClick, { value: 0 });
}

export type ComplianceDocumentType = "sds" | "coa";

/** GA4 `sds_download` for a Safety Data Sheet or Certificate of Analysis (+ the Ads action once set). */
export function trackSdsDownload({ sku, documentType }: { sku?: string; documentType: ComplianceDocumentType }): void {
  pushGa4Event("sds_download", { document_type: documentType, ...(sku ? { sku } : {}) });
  if (ADS_MICRO_SEND_TO.sdsDownload) sendAdsConversion(ADS_MICRO_SEND_TO.sdsDownload, { value: 0 });
}

/**
 * B2B quote requests for products that are not on the shelf ("Available on
 * order · 14+ days", lib/waitlist isQuoteOnly). Client-safe: the window
 * event every "Request quote" button fires, the one modal that answers it
 * (components/RequestQuoteModal, mounted once in app/[locale]/layout), and
 * the contract shared with the server action (lib/actions/quotes
 * requestQuote).
 */

/** Fired on window with the product (and quantity) to ask about. */
export const OPEN_QUOTE_EVENT = "quote-request:open";

/** What the modal needs about the product — a StoreProduct satisfies it. */
export interface QuoteRequestProduct {
  id: string;
  sku: string;
  name: string;
  weightKg: number;
  containerType: string;
  pricedPerKg: boolean;
  pricePerKg: number;
  /** The container's gas price, net of VAT and deposit (pricePerKg × weightKg). */
  cylinderPrice: number;
  priceEstimated: boolean;
  /** Days while on order (Product.leadTimeDays); null → the shop default. */
  leadTimeDays: number | null;
}

export interface OpenQuoteDetail {
  product: QuoteRequestProduct;
  /** From the product page's stepper; 1 elsewhere. */
  qty?: number;
}

export const MAX_QUOTE_QTY = 999;

/** Opens the quote modal. The product is copied, so the caller's object can change freely. */
export function openQuoteRequest(product: QuoteRequestProduct, qty = 1): void {
  const p: QuoteRequestProduct = {
    id: product.id,
    sku: product.sku,
    name: product.name,
    weightKg: product.weightKg,
    containerType: product.containerType,
    pricedPerKg: product.pricedPerKg,
    pricePerKg: product.pricePerKg,
    cylinderPrice: product.cylinderPrice,
    priceEstimated: product.priceEstimated,
    leadTimeDays: product.leadTimeDays ?? null,
  };
  window.dispatchEvent(new CustomEvent<OpenQuoteDetail>(OPEN_QUOTE_EVENT, { detail: { product: p, qty: Math.min(MAX_QUOTE_QTY, Math.max(1, Math.trunc(qty) || 1)) } }));
}

/**
 * Where we deliver: the EU, the EEA, Switzerland, the UK and Ukraine
 * (ISO 3166-1 alpha-2). The modal lists these by their localized names; the
 * server action refuses anything else.
 */
export const QUOTE_DELIVERY_COUNTRIES = [
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
  "IS", "LI", "NO", "CH", "GB", "UA",
] as const;

/** The country a locale most likely orders for — only a starting value, the buyer picks. */
export const LOCALE_COUNTRY: Record<string, string> = {
  bg: "BG", cs: "CZ", da: "DK", de: "DE", el: "GR", et: "EE", fi: "FI", fr: "FR", ga: "IE", hr: "HR", hu: "HU", it: "IT", lt: "LT", lv: "LV",
  mt: "MT", nl: "NL", pl: "PL", pt: "PT", ro: "RO", sk: "SK", sl: "SI", sv: "SE", uk: "UA", es: "ES",
};

export type RequestQuoteErrorCode = "INVALID_INPUT" | "PRODUCT_NOT_FOUND" | "RATE_LIMITED" | "FAILED";

export type RequestQuoteResult =
  | { ok: true; reference: string }
  | { ok: false; code: RequestQuoteErrorCode; fields?: string[] };

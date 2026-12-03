// Contract shared by POST /api/waitlist and the storefront's "Notify me"
// UI. Client-safe: no Prisma, no mail transport, no secrets.

/**
 * Add to cart: on the shelf (inStock and a count — either alone is not
 * enough) and not switched to "On order" by an admin (Product.quoteOnly).
 * `quoteOnly` is required on purpose: a caller that didn't load it would
 * otherwise sell a size the admin took off the cart.
 */
export function isPurchasable(product: { inStock: boolean; stockQuantity: number; quoteOnly: boolean }): boolean {
  return product.inStock && product.stockQuantity > 0 && !product.quoteOnly;
}

/** Days a size takes while on order: its own, else the shop default. */
export const leadTimeOf = (product: { leadTimeDays?: number | null }): number => product.leadTimeDays ?? QUOTE_LEAD_TIME_DAYS;

/** Days a product that is not on the shelf takes to arrive; shown on the badge and in the quote modal. */
export const QUOTE_LEAD_TIME_DAYS = 14;

/**
 * "Available on order · 14+ days": anything listed that is not on the
 * shelf. It never goes in the cart (lib/orders refuses it at checkout) — the
 * buyer sends a quote request instead (RequestQuoteModal → requestQuote) and
 * a manager confirms the final price and delivery date. Without a price yet
 * (a pack size added before the CRM priced it) it reads "Price on request";
 * with one, that price is the anchor.
 */
export const isQuoteOnly = (product: { inStock: boolean; stockQuantity: number; quoteOnly: boolean }): boolean => !isPurchasable(product);

export const isOutOfStock = (product: { inStock: boolean; stockQuantity: number; quoteOnly: boolean }): boolean =>
  !isPurchasable(product);

/** Deliberately permissive — real bounces are the mail provider's job, not a regex's. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const MAX_EMAIL_LENGTH = 254;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidEmail(value: string): boolean {
  const email = normalizeEmail(value);
  return email.length > 0 && email.length <= MAX_EMAIL_LENGTH && EMAIL_PATTERN.test(email);
}

export type WaitlistErrorCode =
  /** Body wasn't usable JSON, or the product reference was missing. */
  | "INVALID_REQUEST"
  /** Address missing or malformed, and no session address to fall back on. */
  | "INVALID_EMAIL"
  /** No product with that id or sku. */
  | "PRODUCT_NOT_FOUND"
  /** The product is already purchasable — nothing to wait for. */
  | "ALREADY_IN_STOCK"
  /** Database write failed. */
  | "FAILED";

export type WaitlistResponse =
  | {
      ok: true;
      /** The address the subscription was filed under, echoed for the UI. */
      email: string;
      /** True when this address was already on the list (the row was re-armed). */
      alreadySubscribed: boolean;
    }
  | { ok: false; code: WaitlistErrorCode };

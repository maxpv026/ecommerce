/**
 * The 3-field "exact ADR shipping quote" (components/ShippingQuoteButton):
 * country + postal code, quantity, email or phone. Client-safe contract
 * shared with the server action (lib/actions/quotes requestShippingQuote).
 * No price is calculated here: the team answers with the carrier's quote.
 */

export const SHIPPING_QUOTE_SOURCES = ["pdp", "pdp_volume", "cart", "checkout"] as const;
export type ShippingQuoteSource = (typeof SHIPPING_QUOTE_SOURCES)[number];

export interface ShippingQuoteLine {
  sku: string;
  /** "R-134a 12 kg" */
  label: string;
  qty: number;
}

/** "2× R-134a 12 kg, 1× R-32 9 kg" */
export const linesText = (lines: readonly ShippingQuoteLine[]) => lines.map((l) => `${l.qty}× ${l.label}`).join(", ");

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** One field takes either: an email address, or a phone number with at least 6 digits. */
export function parseContact(raw: string): { email: string; phone: "" } | { email: ""; phone: string } | null {
  const v = raw.trim();
  if (v.length > 254) return null;
  if (EMAIL.test(v)) return { email: v.toLowerCase(), phone: "" };
  if (/^\+?[\d\s().\-/]+$/.test(v) && v.length <= 32 && v.replace(/\D/g, "").length >= 6) return { email: "", phone: v };
  return null;
}

/** Postal codes across Europe: letters, digits, spaces and hyphens ("10115", "110 00", "SW1A 1AA"). */
export const isPostalCode = (raw: string) => /^[A-Za-z\d][A-Za-z\d \-]{1,10}$/.test(raw.trim());

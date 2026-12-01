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

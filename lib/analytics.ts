/**
 * GA4 events, sent straight to the GA4 property with the Google tag:
 * `gtag('event', name, { ...params, send_to: GA4_ID })`.
 *
 * The property is configured in GoogleTagInit (components/analytics/
 * GoogleTagManager) with `gtag('config', GA4_ID)`, right after the Ads tag
 * and after the Consent Mode v2 default / restored state. `send_to: GA4_ID`
 * routes each event to GA4 only: without it gtag would also hand
 * add_to_cart / purchase … to the configured Google Ads tag
 * (AW-18597677644), whose conversions are reported separately
 * (lib/adsConversions) — so GA4 events can never leak into Ads.
 *
 * GA4 is off — every call a no-op — when NEXT_PUBLIC_GA4_ID is unset (or not
 * a GA4 id), and when the Google tag isn't on the page (preview, local,
 * server render). Never throws: analytics must not break add-to-cart,
 * checkout or the quote form.
 *
 * Prices are EUR, net of VAT, gas only: the refundable cylinder deposit is
 * not revenue and is left out of item prices. `item_variant` is the pack
 * (StoreProduct.weightLabel, e.g. "12 kg cylinder") on every event, so the
 * view_item → add_to_cart → begin_checkout → purchase funnel lines up per size.
 */

import { metaTrack } from "@/lib/consentTags";

const RAW_GA4_ID = process.env.NEXT_PUBLIC_GA4_ID?.trim();

/** The GA4 measurement id, or undefined when GA4 is not configured. Validated: it is written into an inline <script>. */
export const GA4_ID = RAW_GA4_ID && /^G-[A-Z0-9]{4,20}$/.test(RAW_GA4_ID) ? RAW_GA4_ID : undefined;

export interface AnalyticsItem {
  item_id: string;
  item_name: string;
  item_variant?: string;
  price: number;
  quantity: number;
}

export interface EcommercePayload {
  currency: "EUR";
  value: number;
  items: AnalyticsItem[];
  transaction_id?: string;
  tax?: number;
  shipping?: number;
}

export type EcommerceEvent = "view_item" | "add_to_cart" | "remove_from_cart" | "begin_checkout" | "purchase" | "generate_lead";

type GtagWindow = Window & { gtag?: (...args: unknown[]) => void };

const round2 = (n: number) => Math.round(n * 100) / 100;
/** A finite number, rounded to cents — GA4 drops string or NaN values. */
const money = (n: unknown) => {
  const v = Number(n);
  return Number.isFinite(v) ? round2(v) : 0;
};

/** One GA4 event to the GA4 property only. No-op without GA4_ID or the Google tag. */
export function sendGa4Event(name: string, params: Record<string, unknown>): void {
  if (!GA4_ID || typeof window === "undefined") return;
  const gtag = (window as GtagWindow).gtag;
  if (typeof gtag !== "function") return;
  try {
    gtag("event", name, { ...params, send_to: GA4_ID });
  } catch {
    // Analytics must never break the shop.
  }
}

/**
 * Pushes out what GA4 is holding back. gtag.js batches ordinary events for
 * about five seconds, so a click that leaves the page — wa.me opening the
 * WhatsApp app, a tel: link — is lost when a phone suspends or drops the tab
 * first (measured with the live gtag.js; `transport_type: "beacon"` and
 * `event_callback` don't change it, GA4 ignores both). An event whose shared
 * parameters differ from the queued ones can't join the batch, so gtag sends
 * the queue at once: here a `contact_handoff` with another screen_resolution.
 * The held event leaves within ~20 ms, before the browser switches apps, and
 * is still counted exactly once.
 *
 * Only call it when analytics consent is granted — without it GA4 has no
 * event worth rushing. If the event is marked as a key event in GA4 (Admin →
 * Events), gtag sends it immediately by itself and this can go.
 */
export function flushGa4(): void {
  sendGa4Event("contact_handoff", { screen_resolution: "0x0" });
}

/** GA4 e-commerce events that have a Meta Pixel standard-event twin (lib/consentTags). */
const META_EVENT: Partial<Record<EcommerceEvent, string>> = {
  view_item: "ViewContent",
  add_to_cart: "AddToCart",
  begin_checkout: "InitiateCheckout",
  purchase: "Purchase",
};

/**
 * A GA4 e-commerce event; every value, price and quantity goes out as a
 * number. The funnel steps are mirrored to the Meta Pixel with the SAME
 * value (EUR, net, gas only) — a no-op unless the Pixel id is set and the
 * visitor accepted cookies.
 */
export function trackEvent(event: EcommerceEvent, ecommerce: EcommercePayload): void {
  const items = ecommerce.items.map((item) => ({
    ...item,
    price: money(item.price),
    quantity: Math.max(0, Math.round(Number(item.quantity) || 0)),
  }));
  const value = money(ecommerce.value);
  sendGa4Event(event, {
    ...ecommerce,
    value,
    ...(ecommerce.tax !== undefined ? { tax: money(ecommerce.tax) } : {}),
    ...(ecommerce.shipping !== undefined ? { shipping: money(ecommerce.shipping) } : {}),
    items,
  });

  const metaEvent = META_EVENT[event];
  if (metaEvent) {
    metaTrack(
      metaEvent,
      {
        content_ids: items.map((i) => i.item_id),
        contents: items.map((i) => ({ id: i.item_id, quantity: i.quantity, item_price: i.price })),
        content_type: "product",
        ...(items.length === 1 ? { content_name: items[0].item_name } : {}),
        ...(event === "begin_checkout" || event === "purchase" ? { num_items: items.reduce((n, i) => n + i.quantity, 0) } : {}),
        value,
        currency: "EUR",
      },
      // Lets Meta drop a repeated Purchase for the same order.
      event === "purchase" && ecommerce.transaction_id ? `purchase_${ecommerce.transaction_id}` : undefined,
    );
  }
}

/** A cart line (lib/store/cart) as a GA4 item: one cylinder's gas price, net of VAT. */
export function cartItem(line: { sku: string; name: string; variant?: string; pricePerKg: number; weightKg: number }, quantity: number): AnalyticsItem {
  return {
    item_id: line.sku,
    item_name: line.name,
    ...(line.variant ? { item_variant: line.variant } : {}),
    price: round2(line.pricePerKg * line.weightKg),
    quantity,
  };
}

export const itemsValue = (items: AnalyticsItem[]) => round2(items.reduce((sum, i) => sum + i.price * i.quantity, 0));

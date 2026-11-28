/**
 * GA4 e-commerce events for the Google Tag Manager container
 * (components/analytics/GoogleTagManager).
 *
 * Pushed to the dataLayer in GA4's object format — `{ event, ecommerce }`,
 * with the previous ecommerce object cleared first, as Google documents for
 * GTM. That is what a GTM "Custom Event" trigger and a GA4 event tag with
 * "Send e-commerce data" read; a gtag('event', …) call would push an
 * arguments array that GTM triggers ignore.
 *
 * Every call is a no-op when the container isn't on the page (preview,
 * local, server render) — never an error that could break add-to-cart or
 * checkout.
 *
 * Prices are EUR, net of VAT, gas only: the refundable cylinder deposit is
 * not revenue and is left out of item prices.
 */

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

type DataLayerWindow = Window & { dataLayer?: unknown[] };

const round2 = (n: number) => Math.round(n * 100) / 100;

/** generate_lead: a quote request for a product that isn't on the shelf (value = the estimate the buyer saw). */
export function trackEvent(event: "add_to_cart" | "begin_checkout" | "purchase" | "generate_lead", ecommerce: EcommercePayload): void {
  if (typeof window === "undefined") return;
  const dataLayer = (window as DataLayerWindow).dataLayer;
  if (!Array.isArray(dataLayer)) return;
  try {
    dataLayer.push({ ecommerce: null });
    dataLayer.push({ event, ecommerce: { ...ecommerce, value: round2(ecommerce.value) } });
  } catch {
    // Analytics must never break the shop.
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

export const itemsValue = (items: AnalyticsItem[]) => items.reduce((sum, i) => sum + i.price * i.quantity, 0);

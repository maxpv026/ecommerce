"use client";

import { useEffect } from "react";
import { ADS_SEND_TO } from "@/lib/adsConversions";
import { trackEvent, type EcommercePayload } from "@/lib/analytics";

/** Google Ads conversion action for a placed order — the only Primary action (account AW-18597677644). */
const ADS_CONVERSION = ADS_SEND_TO.purchase;

type GtagWindow = Window & { gtag?: (...args: unknown[]) => void };

/**
 * On the order-confirmation page (checkout/success), once per order:
 *
 *  • GA4 `purchase` — once per order per browser (localStorage): a refresh
 *    or a later visit to the same confirmation must not count the revenue
 *    again. `transaction_id` is the invoice number (INV-…).
 *  • Google Ads conversion — once per order per tab session (sessionStorage
 *    `gads_conv_sent_<order id>`), value = the order's net amount (ex VAT),
 *    `transaction_id` = the order id, which Google Ads also de-duplicates on.
 *
 * window.gtag is defined by GoogleTagInit in <head>, before React runs, so
 * it is always there when this effect does — unless the tags are off
 * (preview/local), in which case nothing is sent and nothing is marked.
 */
export default function PurchaseTracker({
  purchase,
  conversion,
}: {
  purchase: EcommercePayload & { transaction_id: string };
  conversion: { orderId: string; valueNet: number };
}) {
  useEffect(() => {
    const key = `ga4-purchase:${purchase.transaction_id}`;
    let seen = false;
    try {
      seen = Boolean(window.localStorage.getItem(key));
      if (!seen) window.localStorage.setItem(key, "1");
    } catch {
      // Storage blocked: GA4's own transaction_id de-duplication still applies.
    }
    if (!seen) trackEvent("purchase", purchase);
  }, [purchase]);

  useEffect(() => {
    const w = window as GtagWindow;
    if (typeof w.gtag !== "function" || !conversion.orderId) return;
    const dedupeKey = `gads_conv_sent_${conversion.orderId}`;
    try {
      if (window.sessionStorage.getItem(dedupeKey)) return;
    } catch {
      // Storage blocked: send anyway — Ads de-duplicates on transaction_id.
    }
    w.gtag("event", "conversion", {
      send_to: ADS_CONVERSION,
      value: Number(conversion.valueNet),
      currency: "EUR",
      transaction_id: String(conversion.orderId),
    });
    try {
      window.sessionStorage.setItem(dedupeKey, "1");
    } catch {
      // see above
    }
  }, [conversion]);

  return null;
}

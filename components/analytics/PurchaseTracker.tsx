"use client";

import { useEffect } from "react";
import { trackEvent, type EcommercePayload } from "@/lib/analytics";

/**
 * GA4 `purchase` on the order-confirmation page (checkout/success), once per
 * order per browser: a refresh or a later visit to the same confirmation
 * must not count the revenue again. `transaction_id` is the invoice number
 * (INV-…) — GA4 also de-duplicates on it.
 */
export default function PurchaseTracker({ purchase }: { purchase: EcommercePayload & { transaction_id: string } }) {
  useEffect(() => {
    const key = `ga4-purchase:${purchase.transaction_id}`;
    try {
      if (window.localStorage.getItem(key)) return;
      window.localStorage.setItem(key, "1");
    } catch {
      // Storage blocked: GA4's own transaction_id de-duplication still applies.
    }
    trackEvent("purchase", purchase);
  }, [purchase]);
  return null;
}

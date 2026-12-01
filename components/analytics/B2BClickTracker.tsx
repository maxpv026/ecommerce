"use client";

import { useEffect } from "react";
import { trackContactClick, trackSdsDownload, type ComplianceDocumentType, type ContactMethod } from "@/lib/adsConversions";

/**
 * One delegated click listener for B2B micro-conversions, so every contact
 * and document link — header, footer, product page, SDS library, order and
 * quote pages, server components included — is tracked without wiring each
 * <a> by hand:
 *
 *  • `mailto:` / `tel:` / WhatsApp (wa.me, api.whatsapp.com) → GA4 `b2b_contact_click`
 *    { contact_method, location }. `location` is the nearest
 *    [data-contact-location], else "header" / "footer", else the page path.
 *  • SDS / CoA documents (/api/documents/{sds|coa}/<sku>, the SDS archive,
 *    /sds/*.pdf) → GA4 `sds_download` { document_type, sku? }.
 *
 * Opt a link (or a whole block) out with data-track-contact="off" — e.g.
 * emergency numbers or the delivery driver's phone, which aren't sales
 * contacts. The admin panel is never tracked.
 */

const LOCALE_PREFIX = /^\/[a-z]{2}(?:-[A-Za-z]{2})?(?=\/|$)/;

function pagePath(): string {
  return window.location.pathname.replace(LOCALE_PREFIX, "") || "/";
}

function contactMethodOf(url: URL): ContactMethod | null {
  if (url.protocol === "mailto:") return "email";
  if (url.protocol === "tel:") return "phone";
  const host = url.hostname.toLowerCase();
  if (host === "wa.me" || host === "api.whatsapp.com" || host === "web.whatsapp.com") return "whatsapp";
  return null;
}

function documentOf(url: URL, anchor: HTMLAnchorElement): { documentType: ComplianceDocumentType; sku?: string } | null {
  if (url.origin !== window.location.origin) return null;
  const path = url.pathname;
  const api = path.match(/^\/api\/documents\/(sds|coa)\/([^/]+)\/?$/i);
  if (api) return { documentType: api[1].toLowerCase() as ComplianceDocumentType, sku: decodeURIComponent(api[2]) };
  const sku = anchor.dataset.sku || undefined;
  if (/^\/api\/documents\/sds-archive\/?$/i.test(path)) return { documentType: "sds", sku };
  if (/^\/sds\/[^/]+\.pdf$/i.test(path)) return { documentType: "sds", sku };
  if (/^\/coa\/[^/]+\.pdf$/i.test(path)) return { documentType: "coa", sku };
  return null;
}

function contactLocation(anchor: HTMLAnchorElement): string {
  const tagged = anchor.closest<HTMLElement>("[data-contact-location]");
  if (tagged?.dataset.contactLocation) return tagged.dataset.contactLocation;
  if (anchor.closest("footer")) return "footer";
  if (anchor.closest("header")) return "header";
  const path = pagePath();
  return path === "/" ? "home" : path.slice(1).replace(/\//g, "_");
}

export default function B2BClickTracker() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      // Left and middle clicks; both open the link.
      if (event.button !== 0 && event.button !== 1) return;
      try {
        const target = event.target instanceof Element ? event.target : null;
        const anchor = target?.closest<HTMLAnchorElement>("a[href]");
        if (!anchor || anchor.closest('[data-track-contact="off"]')) return;
        if (pagePath().startsWith("/admin")) return;
        const url = new URL(anchor.getAttribute("href") ?? "", window.location.href);

        const method = contactMethodOf(url);
        if (method) {
          trackContactClick(method, contactLocation(anchor));
          return;
        }
        const doc = documentOf(url, anchor);
        if (doc) trackSdsDownload(doc);
      } catch {
        // Analytics must never break a link.
      }
    };
    // Capture phase: a handler that stops propagation can't hide the click.
    document.addEventListener("click", onClick, true);
    document.addEventListener("auxclick", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("auxclick", onClick, true);
    };
  }, []);

  return null;
}

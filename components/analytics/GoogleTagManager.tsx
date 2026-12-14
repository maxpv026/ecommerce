import Script from "next/script";
// The stored banner choice (components/analytics/CookieConsent): {analytics, marketing}, legacy key included.
import { INLINE_READ_CONSENT } from "@/lib/consent";
import { ADS_TAG_ID } from "@/lib/adsConversions";
import { GA4_ID } from "@/lib/analytics";
import { CONSENT_TAGS_INIT, hasConsentTags } from "@/lib/consentTags";

/**
 * Google Tag Manager container GTM-T6377ZDK, loaded once from the locale
 * layout with next/script (afterInteractive — after hydration, so it can't
 * cause a hydration warning or delay the first paint). The dataLayer/gtag
 * bootstrap before it is GoogleTagInit, inline in <head>.
 *
 * Production only: Vercel preview deployments and local `next start` would
 * otherwise send test traffic and test orders into the real property.
 * GTM_ENABLED=1 forces it on for a local check.
 *
 * Consent (EU, GDPR / ePrivacy): Google Consent Mode v2 defaults are set to
 * "denied" BEFORE the container loads, so tags run cookieless until the
 * cookie banner (components/analytics/CookieConsent) grants storage with
 * gtag("consent", "update", …). Conversions are still reported — GA4 models
 * them from the cookieless pings — but nothing is stored on the device
 * without consent.
 *
 * GA4 (NEXT_PUBLIC_GA4_ID, e.g. G-T67H03PE10) is configured on the same
 * Google tag, in INIT right after the Ads config — so the Consent Mode
 * defaults and the restored choice always precede it. GTM-T6377ZDK holds no
 * GA4 tag, so this is the property's only source (no duplicate hits).
 * Events go to it with gtag('event', …, { send_to: GA4_ID }) — lib/analytics —
 * which keeps them out of Google Ads. Unset id → no GA4 at all.
 *
 * Google Ads conversions (lib/adsConversions) do NOT go through the
 * container: GTM-T6377ZDK has no AW-18597677644 Google tag, so a
 * gtag('event', 'conversion', …) sitting in the dataLayer reached nobody and
 * all four actions read "Misconfigured" in Google Ads. The Google tag itself
 * (gtag.js?id=AW-18597677644) is loaded here and configured in INIT — after
 * the Consent Mode defaults — so it reads those conversion events directly.
 */
export const GTM_ID = "GTM-T6377ZDK";

export const gtmEnabled = () => process.env.VERCEL_ENV === "production" || process.env.GTM_ENABLED === "1";


/**
 * Runs as a plain inline <script> in <head> — before React, before any
 * component effect and long before gtm.js — so window.gtag exists for every
 * caller (the purchase/conversion tracker included) and the Consent Mode
 * defaults are in the dataLayer ahead of the container. A visitor who
 * already chose gets the "update" right here too — analytics_storage from
 * their Analytics choice, ad_storage / ad_user_data / ad_personalization from
 * Marketing — so tags on the first page view already run with it instead of
 * waiting for React.
 */
const INIT = `
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
window.gtag = gtag;
gtag('consent', 'default', {
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
  analytics_storage: 'denied',
  functionality_storage: 'granted',
  security_storage: 'granted',
  wait_for_update: 500
});
(function () {
  var c = ${INLINE_READ_CONSENT};
  if (!c) return;
  var ads = c.marketing ? 'granted' : 'denied';
  gtag('consent', 'update', { analytics_storage: c.analytics ? 'granted' : 'denied', ad_storage: ads, ad_user_data: ads, ad_personalization: ads });
})();
gtag('js', new Date());
gtag('config', '${ADS_TAG_ID}');${GA4_ID ? `
gtag('config', '${GA4_ID}');` : ""}
window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
`.trim();

/** The dataLayer / gtag / Consent Mode bootstrap, first thing in <head>. */
export function GoogleTagInit() {
  if (!gtmEnabled()) return null;
  return <script id="gtm-init" dangerouslySetInnerHTML={{ __html: INIT }} />;
}

/**
 * Meta Pixel + Microsoft Clarity loader (lib/consentTags), right after the
 * Google bootstrap. Nothing at all unless an id is set; Clarity loads only
 * with Analytics consent, Meta only with Marketing consent.
 */
export function ConsentTagsInit() {
  if (!gtmEnabled() || !hasConsentTags()) return null;
  return <script id="consent-tags-init" dangerouslySetInnerHTML={{ __html: CONSENT_TAGS_INIT }} />;
}

export default function GoogleTagManager() {
  if (!gtmEnabled()) return null;
  return (
    <>
      <Script id="gtm-loader" strategy="afterInteractive" src={`https://www.googletagmanager.com/gtm.js?id=${GTM_ID}`} />
      {/* The Google Ads tag. Commands queued in the dataLayer before it arrives (consent, config, early conversions) run when it loads. */}
      <Script id="gads-gtag" strategy="afterInteractive" src={`https://www.googletagmanager.com/gtag/js?id=${ADS_TAG_ID}`} />
    </>
  );
}

/** The container's no-JavaScript fallback, first thing in <body>. */
export function GoogleTagManagerNoScript() {
  if (!gtmEnabled()) return null;
  return (
    <noscript>
      <iframe src={`https://www.googletagmanager.com/ns.html?id=${GTM_ID}`} height="0" width="0" style={{ display: "none", visibility: "hidden" }} title="Google Tag Manager" />
    </noscript>
  );
}

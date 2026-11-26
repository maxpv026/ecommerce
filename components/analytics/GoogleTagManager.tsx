import Script from "next/script";

/**
 * Google Tag Manager container GTM-T6377ZDK, loaded once from the locale
 * layout with next/script (afterInteractive — after hydration, so it can't
 * cause a hydration warning or delay the first paint).
 *
 * Production only: Vercel preview deployments and local `next start` would
 * otherwise send test traffic and test orders into the real property.
 * GTM_ENABLED=1 forces it on for a local check.
 *
 * Consent (EU, GDPR / ePrivacy): Google Consent Mode v2 defaults are set to
 * "denied" BEFORE the container loads, so tags run cookieless until a
 * consent banner (a CMP template inside GTM, or our own) grants storage with
 * gtag("consent", "update", …). Conversions are still reported — GA4 models
 * them from the cookieless pings — but nothing is stored on the device
 * without consent.
 *
 * E-commerce events are pushed to the dataLayer in the GA4 object format
 * (lib/analytics trackEvent), which is what GTM's "Custom Event" triggers and
 * GA4 event tags read.
 */
export const GTM_ID = "GTM-T6377ZDK";

export const gtmEnabled = () => process.env.VERCEL_ENV === "production" || process.env.GTM_ENABLED === "1";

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
gtag('js', new Date());
gtag('config', '${GTM_ID}');
window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
`.trim();

export default function GoogleTagManager() {
  if (!gtmEnabled()) return null;
  return (
    <>
      <Script id="gtm-init" strategy="afterInteractive" dangerouslySetInnerHTML={{ __html: INIT }} />
      <Script id="gtm-loader" strategy="afterInteractive" src={`https://www.googletagmanager.com/gtm.js?id=${GTM_ID}`} />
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

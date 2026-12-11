/**
 * Consent-gated third-party tags: Meta Pixel and Microsoft Clarity.
 *
 * Both are OFF unless their id is set at build time (NEXT_PUBLIC_* is inlined)
 * AND the visitor accepted cookies in the banner (lib/consent — one binary
 * choice, "granted" | "denied", which covers analytics and marketing alike).
 * Unset id → nothing is written into the page and every helper is a no-op.
 * Like the Google tags they only load where gtmEnabled() (production, or
 * GTM_ENABLED=1 locally).
 *
 * Loading:
 *  • a returning visitor who already accepted — CONSENT_TAGS_INIT, an inline
 *    <script> in <head>, loads them before React, so the product page's
 *    ViewContent (a child effect, it runs before any layout-level effect)
 *    is never lost;
 *  • a visitor who accepts during the visit — components/analytics/
 *    ConsentTags calls window.__meConsentTags(true) on the consent change;
 *  • "Necessary only" afterwards — fbq('consent','revoke') and Clarity
 *    consentv2 denied; metaTrack() also re-reads the stored choice.
 *
 * Meta's own history tracking is switched off (fbq.disablePushState) and
 * ConsentTags sends exactly one PageView per client-side route change, so a
 * Next.js navigation is never counted twice.
 *
 * Client-safe: no server imports.
 */
import { CONSENT_STORAGE_KEY, readConsent } from "@/lib/consent";

const RAW_META = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim();
const RAW_CLARITY = process.env.NEXT_PUBLIC_CLARITY_ID?.trim();

/** Validated: both are written into an inline <script>. */
export const META_PIXEL_ID = RAW_META && /^\d{10,20}$/.test(RAW_META) ? RAW_META : undefined;
export const CLARITY_ID = RAW_CLARITY && /^[a-z0-9]{6,20}$/i.test(RAW_CLARITY) ? RAW_CLARITY : undefined;

export const hasConsentTags = () => Boolean(META_PIXEL_ID || CLARITY_ID);

/** Names for the cookie banner, in the order they're listed after Google's. */
export function consentTagProviders(): string[] {
  return [...(CLARITY_ID ? ["Microsoft Clarity"] : []), ...(META_PIXEL_ID ? ["Meta"] : [])];
}

type TagWindow = Window & {
  fbq?: (...args: unknown[]) => void;
  __meConsentTags?: (granted: boolean) => void;
};

/**
 * window.__meConsentTags(granted) — idempotent: the first grant loads each
 * tag (Meta: init + the page's PageView; Clarity: consentv2 granted), a later
 * grant only re-grants, a denial revokes what was loaded and loads nothing.
 */
export const CONSENT_TAGS_INIT = `
(function (w, d) {
  var META = ${JSON.stringify(META_PIXEL_ID ?? "")}, CLARITY = ${JSON.stringify(CLARITY_ID ?? "")};
  var loaded = { meta: false, clarity: false };
  function meta(granted) {
    if (!META) return;
    if (loaded.meta) { w.fbq('consent', granted ? 'grant' : 'revoke'); return; }
    if (!granted) return;
    loaded.meta = true;
    !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(w,d,'script','https://connect.facebook.net/en_US/fbevents.js');
    w.fbq.disablePushState = true;
    w.fbq('init', META);
    w.fbq('track', 'PageView');
  }
  function clarity(granted) {
    if (!CLARITY) return;
    if (!loaded.clarity) {
      if (!granted) return;
      loaded.clarity = true;
      (function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(w,d,"clarity","script",CLARITY);
    }
    var s = granted ? 'granted' : 'denied';
    w.clarity('consentv2', { ad_Storage: s, analytics_Storage: s });
  }
  w.__meConsentTags = function (granted) {
    try { meta(granted); } catch (e) {}
    try { clarity(granted); } catch (e) {}
  };
  try {
    if (localStorage.getItem('${CONSENT_STORAGE_KEY}') === 'granted') w.__meConsentTags(true);
  } catch (e) {}
})(window, document);
`.trim();

/** Apply the stored choice to the tags (ConsentTags, on every consent change). */
export function applyConsentToTags(): void {
  if (typeof window === "undefined") return;
  try {
    (window as TagWindow).__meConsentTags?.(readConsent() === "granted");
  } catch {
    // Analytics must never break the shop.
  }
}

/**
 * One Meta Pixel standard event. No-op without the id, without consent or
 * before the pixel is on the page; never throws. `eventId` lets Meta
 * deduplicate (e.g. the order id on Purchase).
 */
export function metaTrack(event: string, params?: Record<string, unknown>, eventId?: string): void {
  if (!META_PIXEL_ID || typeof window === "undefined") return;
  if (readConsent() !== "granted") return;
  const fbq = (window as TagWindow).fbq;
  if (typeof fbq !== "function") return;
  try {
    if (eventId) fbq("track", event, params ?? {}, { eventID: eventId });
    else fbq("track", event, params ?? {});
  } catch {
    // Analytics must never break the shop.
  }
}

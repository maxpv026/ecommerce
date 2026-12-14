/**
 * The visitor's cookie choice — two categories, Google Consent Mode v2 on the client.
 *
 *  • analytics → Google `analytics_storage`, Microsoft Clarity (loaded only
 *    with it) and Clarity's `analytics_Storage`;
 *  • marketing → Google `ad_storage`, `ad_user_data`, `ad_personalization`,
 *    Clarity's `ad_Storage` and the Meta Pixel.
 *
 * Stored in localStorage under `cookie_consent_v2` as
 * {"analytics":bool,"marketing":bool}. Visitors who chose before the split
 * have `cookie_consent_status` ("granted" | "denied"): it reads as both
 * categories granted / denied, and is rewritten to the new key (and removed)
 * the first time the client reads it. The <head> bootstraps
 * (GoogleTagInit, CONSENT_TAGS_INIT) read both keys the same way, so the
 * first page view of a returning visitor already runs with their choice.
 *
 * This module is what the banner and the footer's "Cookie settings" use to
 * change it. Client-safe, no imports.
 */

export const CONSENT_STORAGE_KEY = "cookie_consent_v2";
/** The single "granted" | "denied" value from before the split. */
export const LEGACY_CONSENT_KEY = "cookie_consent_status";
/** Fired on window to reopen the banner (footer "Cookie settings"). */
export const OPEN_CONSENT_EVENT = "cookie-consent:open";
/** Fired on window after a choice, so subscribers re-read it. */
const CHANGE_EVENT = "cookie-consent:change";

export interface ConsentChoice {
  analytics: boolean;
  marketing: boolean;
}

export const ALL_GRANTED: ConsentChoice = { analytics: true, marketing: true };
export const NONE_GRANTED: ConsentChoice = { analytics: false, marketing: false };

/**
 * The same parse as the inline <head> scripts: the new key, else the legacy
 * one. Returns the raw choice and whether it came from the legacy key.
 */
function parseStored(v2: string | null, legacy: string | null): { choice: ConsentChoice; legacy: boolean } | null {
  if (v2) {
    try {
      const o = JSON.parse(v2) as Partial<ConsentChoice>;
      if (o && typeof o === "object") return { choice: { analytics: o.analytics === true, marketing: o.marketing === true }, legacy: false };
    } catch {
      // Unreadable value: treat as no choice, so the banner asks again.
    }
    return null;
  }
  if (legacy === "granted") return { choice: ALL_GRANTED, legacy: true };
  if (legacy === "denied") return { choice: NONE_GRANTED, legacy: true };
  return null;
}

// useSyncExternalStore needs the same object while nothing changed.
let cacheKey: string | null | undefined;
let cacheValue: ConsentChoice | null = null;

export function readConsent(): ConsentChoice | null {
  let v2: string | null = null;
  let legacy: string | null = null;
  try {
    v2 = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    legacy = v2 ? null : window.localStorage.getItem(LEGACY_CONSENT_KEY);
  } catch {
    return null;
  }
  const key = `${v2}|${legacy}`;
  if (key === cacheKey) return cacheValue;
  const parsed = parseStored(v2, legacy);
  if (parsed?.legacy) {
    // One-time migration: same meaning, new key.
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(parsed.choice));
      window.localStorage.removeItem(LEGACY_CONSENT_KEY);
    } catch {
      // Storage blocked: the legacy value keeps working for this page view.
    }
  }
  cacheKey = key;
  cacheValue = parsed ? parsed.choice : null;
  return cacheValue;
}

type GtagWindow = Window & { gtag?: (...args: unknown[]) => void; dataLayer?: unknown[] };

/** Google Consent Mode v2 signals for a choice. */
export function googleConsentSignals(choice: ConsentChoice): Record<string, "granted" | "denied"> {
  const ads = choice.marketing ? "granted" : "denied";
  return {
    analytics_storage: choice.analytics ? "granted" : "denied",
    ad_storage: ads,
    ad_user_data: ads,
    ad_personalization: ads,
  };
}

export function saveConsent(choice: ConsentChoice): void {
  const value: ConsentChoice = { analytics: choice.analytics === true, marketing: choice.marketing === true };
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(value));
    window.localStorage.removeItem(LEGACY_CONSENT_KEY);
  } catch {
    // Storage blocked (private mode, site data off): the choice still applies to this page view.
  }
  const w = window as GtagWindow;
  if (typeof w.gtag === "function") {
    w.gtag("consent", "update", googleConsentSignals(value));
    // A dataLayer event too, so a GTM trigger can react to the change in this page view.
    w.dataLayer?.push({
      event: "cookie_consent_update",
      cookie_consent_analytics: value.analytics ? "granted" : "denied",
      cookie_consent_marketing: value.marketing ? "granted" : "denied",
    });
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function subscribeConsent(onChange: () => void): () => void {
  const onStorage = (e: StorageEvent) => (e.key === CONSENT_STORAGE_KEY || e.key === LEGACY_CONSENT_KEY) && onChange();
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export const openConsentSettings = () => window.dispatchEvent(new Event(OPEN_CONSENT_EVENT));

/**
 * For the inline <head> scripts: a JS expression that evaluates to the
 * stored choice ({analytics, marketing}) or null — the same rules as
 * parseStored, without imports.
 */
export const INLINE_READ_CONSENT = `(function () {
  try {
    var v = localStorage.getItem('${CONSENT_STORAGE_KEY}');
    if (v) { var o = JSON.parse(v); return o && typeof o === 'object' ? { analytics: o.analytics === true, marketing: o.marketing === true } : null; }
    var l = localStorage.getItem('${LEGACY_CONSENT_KEY}');
    if (l === 'granted') return { analytics: true, marketing: true };
    if (l === 'denied') return { analytics: false, marketing: false };
  } catch (e) {}
  return null;
})()`;

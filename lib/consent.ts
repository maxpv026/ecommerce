/**
 * The visitor's cookie choice — Google Consent Mode v2 on the client.
 *
 * Stored in localStorage under `cookie_consent_status` ("granted" | "denied").
 * The defaults ("denied") and, for a returning visitor who accepted, the
 * "granted" update are already applied in <head> by GoogleTagInit before the
 * container loads; this module is what the banner and the footer's "Cookie
 * settings" link use to change it afterwards. Client-safe, no imports.
 */

export const CONSENT_STORAGE_KEY = "cookie_consent_status";
/** Fired on window to reopen the banner (footer "Cookie settings"). */
export const OPEN_CONSENT_EVENT = "cookie-consent:open";
/** Fired on window after a choice, so subscribers re-read it. */
const CHANGE_EVENT = "cookie-consent:change";

export type ConsentStatus = "granted" | "denied";

const SIGNALS = ["ad_storage", "ad_user_data", "ad_personalization", "analytics_storage"] as const;

type GtagWindow = Window & { gtag?: (...args: unknown[]) => void; dataLayer?: unknown[] };

export function readConsent(): ConsentStatus | null {
  try {
    const value = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    return value === "granted" || value === "denied" ? value : null;
  } catch {
    return null;
  }
}

export function saveConsent(status: ConsentStatus): void {
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, status);
  } catch {
    // Storage blocked (private mode, site data off): the choice still applies to this page view.
  }
  const w = window as GtagWindow;
  if (typeof w.gtag === "function") {
    w.gtag("consent", "update", Object.fromEntries(SIGNALS.map((s) => [s, status])));
    // A dataLayer event too, so a GTM trigger can react to the change in this page view.
    w.dataLayer?.push({ event: "cookie_consent_update", cookie_consent_status: status });
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function subscribeConsent(onChange: () => void): () => void {
  const onStorage = (e: StorageEvent) => e.key === CONSENT_STORAGE_KEY && onChange();
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export const openConsentSettings = () => window.dispatchEvent(new Event(OPEN_CONSENT_EVENT));

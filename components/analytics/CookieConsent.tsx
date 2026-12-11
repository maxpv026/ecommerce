"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Cookie } from "lucide-react";
import { OPEN_CONSENT_EVENT, readConsent, saveConsent, subscribeConsent, type ConsentStatus } from "@/lib/consent";
import { consentTagProviders } from "@/lib/consentTags";

/** Every tag the one "Accept all" covers — Clarity / Meta only when their id is set. */
const PROVIDERS = ["Google Analytics", "Google Ads", ...consentTagProviders()];

/**
 * The cookie banner (Google Consent Mode v2). Two equal choices — "Accept
 * all" and "Necessary only" — because refusing must be as easy as accepting.
 * Mounted only where the Google tags load (app/[locale]/layout).
 *
 * Placement keeps every primary action free:
 *   • phones — at the TOP of the screen, over the app bar, never over the
 *     bottom dock, the product page's sticky "Add to cart" bar or
 *     checkout's "Place order";
 *   • md and up — a small card in the bottom-left corner (the chat launcher
 *     is bottom-right).
 *
 * Rendered client-only: the server snapshot is "no decision needed", so the
 * HTML never contains it and there is nothing to hydrate-mismatch.
 */

const NO_DECISION_NEEDED = "server" as const;

export default function CookieConsent() {
  const t = useTranslations("CookieConsent");
  const locale = useLocale();
  const stored = useSyncExternalStore<ConsentStatus | null | typeof NO_DECISION_NEEDED>(subscribeConsent, readConsent, () => NO_DECISION_NEEDED);
  const [reopened, setReopened] = useState(false);

  useEffect(() => {
    const open = () => setReopened(true);
    window.addEventListener(OPEN_CONSENT_EVENT, open);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, open);
  }, []);

  const visible = stored === null || reopened;
  if (stored === NO_DECISION_NEEDED || !visible) return null;

  const choose = (status: ConsentStatus) => {
    saveConsent(status);
    setReopened(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="cookie-consent-title"
      aria-describedby="cookie-consent-body"
      data-cookie-consent
      className="fixed inset-x-0 top-0 z-[110] px-3 pt-[calc(8px+env(safe-area-inset-top))] md:inset-x-auto md:bottom-6 md:left-6 md:top-auto md:w-[400px] md:px-0 md:pt-0"
    >
      <div className="rounded-[18px] border border-slate-900/[.1] bg-white/95 p-3.5 shadow-[0_24px_60px_-28px_rgba(15,23,42,.55)] backdrop-blur-xl backdrop-saturate-150 md:rounded-[20px] md:p-5 dark:border-white/[.1] dark:bg-slate-900/95">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 hidden h-8 w-8 flex-none items-center justify-center rounded-xl bg-slate-900/[.05] text-slate-700 md:flex dark:bg-white/[.08] dark:text-slate-200" aria-hidden>
            <Cookie size={16} strokeWidth={2} />
          </span>
          <div className="min-w-0">
            <p id="cookie-consent-title" className="m-0 text-[13.5px] font-semibold tracking-[-.015em] text-slate-900 dark:text-white">
              {t("title")}
            </p>
            <p id="cookie-consent-body" className="m-0 mt-1 text-[12.5px] leading-[1.5] text-slate-600 dark:text-slate-300">
              {t("body", { providers: PROVIDERS.join(locale === "zh" ? "、" : ", ") })}
            </p>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 md:mt-4">
          <button
            type="button"
            onClick={() => choose("denied")}
            data-cookie-necessary
            className="min-h-[40px] rounded-xl border border-slate-900/[.14] bg-white px-3 py-1.5 text-[13px] font-semibold leading-tight text-slate-800 transition-colors hover:bg-slate-50 dark:border-white/[.16] dark:bg-white/[.04] dark:text-slate-100 dark:hover:bg-white/[.08]"
          >
            {t("necessary")}
          </button>
          <button
            type="button"
            onClick={() => choose("granted")}
            data-cookie-accept
            className="min-h-[40px] rounded-xl bg-slate-900 px-3 py-1.5 text-[13px] font-semibold leading-tight text-white transition-colors hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
          >
            {t("accept")}
          </button>
        </div>
      </div>
    </div>
  );
}

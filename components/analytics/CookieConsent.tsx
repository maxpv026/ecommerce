"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Cookie } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ALL_GRANTED, NONE_GRANTED, OPEN_CONSENT_EVENT, readConsent, saveConsent, subscribeConsent, type ConsentChoice } from "@/lib/consent";
import { analyticsProviders, marketingProviders } from "@/lib/consentTags";

/** The tools behind each category — Clarity / Meta only when their id is set. */
const ANALYTICS = analyticsProviders();
const MARKETING = marketingProviders();
const ALL = [...ANALYTICS, ...MARKETING];

/**
 * The cookie banner (Google Consent Mode v2, two categories — lib/consent).
 * "Accept all" and "Necessary only" side by side, because refusing must be
 * as easy as accepting; "Customize" opens the two switches (Analytics,
 * Marketing). The footer's "Cookie settings" reopens it straight on the
 * switches, set to the stored choice, so either category can be changed or
 * withdrawn. Mounted only where the Google tags load (app/[locale]/layout).
 *
 * Placement keeps every primary action free:
 *   • phones — at the TOP of the screen, over the app bar, never over the
 *     bottom dock, the product page's sticky "Add to cart" bar or
 *     checkout's "Place order";
 *   • md and up — a card in the bottom-left corner (the chat launcher is
 *     bottom-right).
 *
 * Rendered client-only: the server snapshot is "no decision needed", so the
 * HTML never contains it and there is nothing to hydrate-mismatch.
 */

const NO_DECISION_NEEDED = "server" as const;

export default function CookieConsent() {
  const t = useTranslations("CookieConsent");
  const locale = useLocale();
  const stored = useSyncExternalStore<ConsentChoice | null | typeof NO_DECISION_NEEDED>(subscribeConsent, readConsent, () => NO_DECISION_NEEDED);
  const [reopened, setReopened] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const [draft, setDraft] = useState<ConsentChoice>(NONE_GRANTED);

  useEffect(() => {
    const open = () => {
      // Reopened from "Cookie settings": the switches, showing what is stored now.
      setDraft(readConsent() ?? NONE_GRANTED);
      setCustomizing(true);
      setReopened(true);
    };
    window.addEventListener(OPEN_CONSENT_EVENT, open);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, open);
  }, []);

  const visible = stored === null || reopened;
  if (stored === NO_DECISION_NEEDED || !visible) return null;

  const list = (names: string[]) => names.join(locale === "zh" ? "、" : ", ");
  const choose = (choice: ConsentChoice) => {
    saveConsent(choice);
    setReopened(false);
    setCustomizing(false);
  };
  const startCustomizing = () => {
    setDraft(stored ?? NONE_GRANTED);
    setCustomizing(true);
  };

  const SECONDARY =
    "min-h-[40px] rounded-xl border border-slate-900/[.14] bg-white px-3 py-1.5 text-[13px] font-semibold leading-tight text-slate-800 transition-colors hover:bg-slate-50 dark:border-white/[.16] dark:bg-white/[.04] dark:text-slate-100 dark:hover:bg-white/[.08]";
  const PRIMARY =
    "min-h-[40px] rounded-xl bg-slate-900 px-3 py-1.5 text-[13px] font-semibold leading-tight text-white transition-colors hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200";

  const rows: { key: "necessary" | "analytics" | "marketing"; label: string; desc: string; on: boolean; locked?: boolean }[] = [
    { key: "necessary", label: t("necessaryLabel"), desc: t("necessaryDesc"), on: true, locked: true },
    { key: "analytics", label: t("analyticsLabel"), desc: t("analyticsDesc", { providers: list(ANALYTICS) }), on: draft.analytics },
    { key: "marketing", label: t("marketingLabel"), desc: t("marketingDesc", { providers: list(MARKETING) }), on: draft.marketing },
  ];

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="cookie-consent-title"
      aria-describedby="cookie-consent-body"
      data-cookie-consent
      data-cookie-mode={customizing ? "customize" : "simple"}
      className="fixed inset-x-0 top-0 z-[110] px-3 pt-[calc(8px+env(safe-area-inset-top))] md:inset-x-auto md:bottom-6 md:left-6 md:top-auto md:w-[400px] md:px-0 md:pt-0"
    >
      <div className="max-h-[calc(100dvh-16px)] overflow-y-auto overscroll-contain rounded-[18px] border border-slate-900/[.1] bg-white/95 p-3.5 shadow-[0_24px_60px_-28px_rgba(15,23,42,.55)] backdrop-blur-xl backdrop-saturate-150 md:max-h-[calc(100dvh-48px)] md:rounded-[20px] md:p-5 dark:border-white/[.1] dark:bg-slate-900/95">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 hidden h-8 w-8 flex-none items-center justify-center rounded-xl bg-slate-900/[.05] text-slate-700 md:flex dark:bg-white/[.08] dark:text-slate-200" aria-hidden>
            <Cookie size={16} strokeWidth={2} />
          </span>
          <div className="min-w-0">
            <p id="cookie-consent-title" className="m-0 text-[13.5px] font-semibold tracking-[-.015em] text-slate-900 dark:text-white">
              {t("title")}
            </p>
            <p id="cookie-consent-body" className="m-0 mt-1 text-[12.5px] leading-[1.5] text-slate-600 dark:text-slate-300">
              {t("body", { providers: list(ALL) })}
            </p>
          </div>
        </div>

        {customizing && (
          <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0" data-cookie-categories>
            {rows.map((row) => (
              <li key={row.key} className="flex items-start gap-3 rounded-xl border border-slate-900/[.08] px-3 py-2.5 dark:border-white/[.1]">
                <span className="min-w-0 flex-1">
                  <span id={`cookie-cat-${row.key}`} className="block text-[13px] font-semibold text-slate-900 dark:text-white">{row.label}</span>
                  <span className="mt-0.5 block text-[11.5px] leading-[1.45] text-slate-600 dark:text-slate-300">{row.desc}</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={row.on}
                  aria-labelledby={`cookie-cat-${row.key}`}
                  disabled={row.locked}
                  onClick={() => !row.locked && setDraft((d) => ({ ...d, [row.key]: !d[row.key as keyof ConsentChoice] }))}
                  data-cookie-toggle={row.key}
                  className={`relative mt-0.5 inline-flex h-6 w-10 flex-none items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-60 ${
                    row.on ? "bg-slate-900 dark:bg-white" : "bg-slate-300 dark:bg-white/20"
                  }`}
                >
                  <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform dark:bg-slate-900 ${row.on ? "translate-x-[18px]" : "translate-x-0.5"}`} />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-3 grid grid-cols-2 gap-2 md:mt-4">
          {customizing ? (
            <button type="button" onClick={() => choose(draft)} data-cookie-save className={SECONDARY}>
              {t("save")}
            </button>
          ) : (
            <button type="button" onClick={() => choose(NONE_GRANTED)} data-cookie-necessary className={SECONDARY}>
              {t("necessary")}
            </button>
          )}
          <button type="button" onClick={() => choose(ALL_GRANTED)} data-cookie-accept className={PRIMARY}>
            {t("accept")}
          </button>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[12px]">
          {customizing ? (
            <button type="button" onClick={() => choose(NONE_GRANTED)} data-cookie-necessary className="font-semibold text-slate-600 underline-offset-2 hover:underline dark:text-slate-300">
              {t("necessary")}
            </button>
          ) : (
            <button type="button" onClick={startCustomizing} data-cookie-customize className="font-semibold text-slate-700 underline-offset-2 hover:underline dark:text-slate-200">
              {t("customize")}
            </button>
          )}
          <Link href="/legal/privacy" data-cookie-privacy className="text-slate-500 underline underline-offset-2 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200">
            {t("privacyLink")}
          </Link>
        </div>
      </div>
    </div>
  );
}

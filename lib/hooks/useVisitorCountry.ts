"use client";

import { useSyncExternalStore } from "react";
import { useLocale } from "next-intl";
import { LOCALE_COUNTRY } from "@/lib/quoteRequest";

/** The capital's (or only) time zone → country, for the countries we deliver to. */
const ZONE_COUNTRY: Record<string, string> = {
  "Europe/Berlin": "DE", "Europe/Busingen": "DE", "Europe/Vienna": "AT", "Europe/Zurich": "CH", "Europe/Prague": "CZ", "Europe/Bratislava": "SK", "Europe/Warsaw": "PL",
  "Europe/Kyiv": "UA", "Europe/Kiev": "UA", "Europe/Sofia": "BG", "Europe/Budapest": "HU", "Europe/Paris": "FR", "Europe/Rome": "IT", "Europe/Madrid": "ES", "Europe/Amsterdam": "NL",
  "Europe/Brussels": "BE", "Europe/Copenhagen": "DK", "Europe/Stockholm": "SE", "Europe/Helsinki": "FI", "Europe/Oslo": "NO", "Europe/London": "GB", "Europe/Dublin": "IE",
  "Europe/Lisbon": "PT", "Europe/Athens": "GR", "Europe/Bucharest": "RO", "Europe/Zagreb": "HR", "Europe/Ljubljana": "SI", "Europe/Vilnius": "LT", "Europe/Riga": "LV",
  "Europe/Tallinn": "EE", "Europe/Luxembourg": "LU", "Europe/Malta": "MT", "Asia/Nicosia": "CY",
};

const subscribe = () => () => undefined;
const zoneCountry = (): string | null => {
  try {
    return ZONE_COUNTRY[Intl.DateTimeFormat().resolvedOptions().timeZone] ?? null;
  } catch {
    return null;
  }
};

/**
 * Where this visitor most likely wants delivery, as an ISO code: the
 * browser's time zone, else the language's country, else null. Only ever a
 * starting value or an order of display — the buyer can change it. Nothing
 * is requested or stored. The server render uses the language alone, so the
 * static HTML and hydration agree.
 */
export function useVisitorCountry(): string | null {
  const byLocale = LOCALE_COUNTRY[useLocale()] ?? null;
  return useSyncExternalStore(subscribe, () => zoneCountry() ?? byLocale, () => byLocale);
}

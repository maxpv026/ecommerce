/**
 * Countries for delivery and VAT (lib/vat). Addresses store the country as
 * typed ("Deutschland", "CZ", "Czech Republic"…), so the VAT decision needs
 * an ISO 3166-1 alpha-2 code recovered from that text: a 2-letter code as
 * is, otherwise a name in any of the shop's languages (Intl.DisplayNames).
 * Client-safe.
 */

/** The 27 member states. VAT ids use "EL" for Greece. */
export const EU_COUNTRIES = ["AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE"] as const;
/** Where we deliver (the quote form's list): the EU plus these. */
export const DELIVERY_COUNTRIES = [...EU_COUNTRIES, "IS", "LI", "NO", "CH", "GB", "UA"] as const;

export const isEuCountry = (code: string | null | undefined) => Boolean(code && (EU_COUNTRIES as readonly string[]).includes(code));

const NAME_LOCALES = ["en", "de", "uk", "pl", "cs", "sk", "fr", "it", "es", "nl", "bg", "ru", "ro", "hu", "pt", "sv", "da", "fi", "el", "hr", "sl", "lt", "lv", "et", "tr"];
const norm = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}]+/gu, " ").trim();
let byName: Map<string, string> | null = null;
function names(): Map<string, string> {
  if (byName) return byName;
  byName = new Map();
  for (const loc of NAME_LOCALES) {
    let dn: Intl.DisplayNames;
    try {
      dn = new Intl.DisplayNames([loc], { type: "region" });
    } catch {
      continue;
    }
    for (const code of DELIVERY_COUNTRIES) {
      const n = dn.of(code);
      if (n) byName.set(norm(n), code);
    }
  }
  for (const [alias, code] of Object.entries({ "czech republic": "CZ", holland: "NL", "great britain": "GB", england: "GB", "united kingdom": "GB", uk: "GB", "slovak republic": "SK", ukraina: "UA", ukraine: "UA", hellas: "GR", el: "GR" })) byName.set(alias, code);
  return byName;
}

/** ISO code for a typed country ("CZ", "Česko", "Germany"), or null when it can't be told. */
export function countryCodeOf(value: string | null | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  const upper = raw.toUpperCase();
  if (/^[A-Z]{2}$/.test(upper)) return upper === "EL" ? "GR" : upper === "UK" ? "GB" : upper;
  return names().get(norm(raw)) ?? null;
}

/** The country's name in `locale` (falls back to the code). */
export function countryName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

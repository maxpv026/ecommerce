import "server-only";
import { cookies, headers } from "next/headers";
import { LOCALE_COOKIE, routing, type AppLocale } from "@/i18n/routing";

/**
 * The language a brand-new account is saved with (User.locale).
 *
 * It matters beyond the first page: the sign-in flow (lib/hooks/useAuthFlow)
 * sends a user to their saved locale after they sign in, and every email
 * (codes, orders, invoices) is written in it. A row left at the schema
 * default "en" switched a Ukrainian visitor to English the moment their new
 * account's session arrived — and re-wrote their NEXT_LOCALE cookie to en.
 *
 * Order: the language of the page they signed up on (sent by the client;
 * for Google, the page Auth.js will return them to — its callback-url
 * cookie — or the Referer) → their NEXT_LOCALE cookie → the best
 * Accept-Language match → "en", only when nothing they use is supported.
 *
 * next-intl's getLocale() is deliberately not consulted: outside a
 * /[locale] page (the /api/auth callback) it falls back to the default
 * locale, i.e. answers "en" for a visitor who never chose it.
 */

export const isAppLocale = (value: unknown): value is AppLocale =>
  typeof value === "string" && (routing.locales as readonly string[]).includes(value);

/** Best supported match for an Accept-Language header ("uk-UA,uk;q=0.9,en;q=0.8" → "uk"), or null. */
export function matchAcceptLanguage(header: string | null | undefined): AppLocale | null {
  if (!header) return null;
  const ranked = header
    .split(",")
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      return { tag: tag.trim().toLowerCase(), q: q ? Number(q.slice(2)) : 1, index };
    })
    .filter((entry) => entry.tag && entry.tag !== "*" && Number.isFinite(entry.q) && entry.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);
  for (const { tag } of ranked) {
    if (isAppLocale(tag)) return tag;
    const base = tag.split("-")[0];
    if (isAppLocale(base)) return base;
  }
  return null;
}

/** The locale prefix of a same-site URL or path ("/uk/products/…" → "uk"), or null. */
export function localeOfUrl(url: string | null | undefined): AppLocale | null {
  if (!url) return null;
  try {
    const first = new URL(url, "http://local").pathname.split("/")[1];
    return isAppLocale(first) ? first : null;
  } catch {
    return null;
  }
}

/** See the module comment. Never throws; outside a request it is the default locale. */
export async function resolveNewUserLocale(explicit?: string | null): Promise<AppLocale> {
  if (isAppLocale(explicit)) return explicit;
  // Promise.resolve().then: outside a request these throw synchronously.
  const jar = await Promise.resolve().then(() => cookies()).catch(() => null);
  const head = await Promise.resolve().then(() => headers()).catch(() => null);
  const fromPage =
    localeOfUrl(jar?.get("__Secure-authjs.callback-url")?.value) ??
    localeOfUrl(jar?.get("authjs.callback-url")?.value) ??
    localeOfUrl(head?.get("referer"));
  if (fromPage) return fromPage;
  const cookie = jar?.get(LOCALE_COOKIE.name)?.value;
  if (isAppLocale(cookie)) return cookie;
  return matchAcceptLanguage(head?.get("accept-language")) ?? routing.defaultLocale;
}

import "server-only";
import { cookies, headers } from "next/headers";
import { LOCALE_COOKIE, routing, type AppLocale } from "@/i18n/routing";

/**
 * The language an account is saved with (User.locale) — what every email
 * (codes, orders, invoices) is written in.
 *
 * A row left at the schema default "en" used to switch a Ukrainian visitor
 * to English the moment their session arrived: sign-in redirected to the
 * saved locale. Sign-in now keeps the page's language instead and saves it
 * (auth.ts jwt, browsingLocale below); a new account starts in it too.
 * Explicit choices (header / profile switchers) save via updateUserLocale.
 *
 * Order: the language of the page they are on (sent by the client, else the
 * Referer; for Google, the page Auth.js will return them to — its
 * callback-url cookie) → their NEXT_LOCALE cookie → the best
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

/**
 * The language this request is being browsed in, or null when nothing says
 * (see the module comment for the order; no default). Used at every sign-in
 * to keep User.locale in step with the language the person actually uses —
 * a null leaves the saved value alone.
 */
export async function browsingLocale(explicit?: string | null): Promise<AppLocale | null> {
  if (isAppLocale(explicit)) return explicit;
  // Promise.resolve().then: outside a request these throw synchronously.
  const jar = await Promise.resolve().then(() => cookies()).catch(() => null);
  const head = await Promise.resolve().then(() => headers()).catch(() => null);
  // Referer first: on a credentials sign-in or a Server Action it is the
  // page they are on (same-origin, full URL under strict-origin-when-cross-
  // origin). The callback-url cookie would be the PREVIOUS sign-in's page —
  // Auth.js only rewrites it on this request's response. On the Google
  // callback the Referer is Google's bare origin (no locale), so the cookie,
  // set just before leaving for Google, is the one that answers.
  const fromPage =
    localeOfUrl(head?.get("referer")) ??
    localeOfUrl(jar?.get("__Secure-authjs.callback-url")?.value) ??
    localeOfUrl(jar?.get("authjs.callback-url")?.value);
  if (fromPage) return fromPage;
  const cookie = jar?.get(LOCALE_COOKIE.name)?.value;
  if (isAppLocale(cookie)) return cookie;
  return matchAcceptLanguage(head?.get("accept-language"));
}

/** A new account's language: the browsing locale, else "en". Never throws. */
export async function resolveNewUserLocale(explicit?: string | null): Promise<AppLocale> {
  return (await browsingLocale(explicit)) ?? routing.defaultLocale;
}

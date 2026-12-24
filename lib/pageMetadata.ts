import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

/**
 * A page's <title> and description in the visitor's language, from message
 * keys: `export const generateMetadata = localizedMetadata("Cart.yourCart", …)`.
 *
 * The locale is read from the route params, not the request: generateMetadata
 * runs as its own render, and reading the request would make a static page
 * dynamic. A key a language doesn't have yet reads as English (i18n/request).
 * Without a description the page inherits the root layout's localized one.
 */
export function localizedMetadata(titleKey: string, { descriptionKey, noindex = false }: { descriptionKey?: string; noindex?: boolean } = {}) {
  return async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
    const { locale } = await params;
    const t = await getTranslations({ locale });
    return {
      title: `${t(titleKey)} — My Energy`,
      ...(descriptionKey ? { description: t(descriptionKey) } : {}),
      ...(noindex ? { robots: { index: false, follow: false } } : {}),
    };
  };
}

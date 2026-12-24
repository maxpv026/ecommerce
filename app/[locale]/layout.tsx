import { Suspense } from "react";
import GoogleTagManager, { ConsentTagsInit, GoogleTagInit, GoogleTagManagerNoScript, gtmEnabled } from "@/components/analytics/GoogleTagManager";
import CookieConsent from "@/components/analytics/CookieConsent";
import B2BClickTracker from "@/components/analytics/B2BClickTracker";
import ConsentTags from "@/components/analytics/ConsentTags";
import { hasConsentTags } from "@/lib/consentTags";
import RequestQuoteModal from "@/components/RequestQuoteModal";
import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import Footer from "@/components/Footer";
import AIChatWidgetMount from "@/components/AIChatWidgetMount";
import SmartOrderMount from "@/components/smartOrder/SmartOrderMount";
import FgasModalMount from "@/components/fgas/FgasModalMount";
import MobileAppShell from "@/components/MobileAppShell";
import SiteAnnouncementBanner from "@/components/SiteAnnouncementBanner";
import { CartCountProvider } from "@/components/CartCountProvider";
import AuthProvider from "@/components/AuthProvider";
import ToastProvider from "@/components/ToastProvider";
import ThemeSync from "@/components/ThemeSync";
import CartServerSync from "@/components/cart/CartServerSync";
import { routing } from "@/i18n/routing";
import { globalClientMessages } from "@/lib/i18n/clientMessages";
import "./globals.css";

/** The home page's title and description, and the fallback for pages that set none. */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Meta" });
  return { title: t("homeTitle"), description: t("homeDescription") };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Lets the mobile app-shell screens read real safe-area insets
  // (env(safe-area-inset-bottom)) behind the iPhone home indicator.
  viewportFit: "cover",
};

const THEME_INIT_SCRIPT = `
(function () {
  try {
    // "light" | "dark" | "system" (or absent = system). Keep in step with lib/theme.ts.
    var stored = localStorage.getItem("halocore-theme");
    var isDark = stored === "dark" || (stored !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    if (isDark) document.documentElement.classList.add("dark");
  } catch (e) {}
})();
`;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function RootLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  // Tells next-intl which locale this render is for. Without it, getMessages()
  // below falls back to reading the locale off the incoming request headers,
  // and reading request headers is what makes a render dynamic — so every
  // page under this layout was server-rendered on demand, including ones with
  // no user-specific content at all. Pages still have to opt in individually
  // (each calls setRequestLocale too), but nothing can be static until this
  // line exists.
  setRequestLocale(locale);

  // Only what every page's client components can read: e-mail and
  // route-specific namespaces are left out of the HTML here and handed back
  // by the routes that need them (lib/i18n/clientMessages).
  const messages = globalClientMessages(await getMessages());

  return (
    <html lang={locale} className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <GoogleTagInit />
        <ConsentTagsInit />
      </head>
      {/* Color intentionally omitted here: globals.css's `body { background:
          var(--background); color: var(--foreground); }` already applies
          the exact light/dark values unconditionally — Tailwind color
          classes here would just be redundant (and, being generic
          slate/gray, wrong for dark mode's "rich obsidian" palette). */}
      <body className="min-h-full flex flex-col">
        <GoogleTagManagerNoScript />
        <GoogleTagManager />
        <NextIntlClientProvider messages={messages}>
          <AuthProvider>
            <ThemeSync />
            <CartServerSync />
            <CartCountProvider>
              <Suspense fallback={null}>
                <SiteAnnouncementBanner />
              </Suspense>
              <MobileAppShell>{children}</MobileAppShell>
              <Footer />
              <AIChatWidgetMount />
              <SmartOrderMount />
              {/* Suspense: it reads ?fgas=upload, which must not opt pages out of static rendering. */}
              <Suspense fallback={null}>
                <FgasModalMount />
              </Suspense>
              <ToastProvider />
              {/* One quote form for every "Request quote" button (lib/quoteRequest openQuoteRequest). */}
              <RequestQuoteModal />
              {/* Only where the Google tags load: without them nothing non-essential is stored. */}
              {gtmEnabled() && <CookieConsent />}
              {/* Contact (mailto / tel / WhatsApp) and SDS / CoA link clicks → GA4 micro-conversions. */}
              {gtmEnabled() && <B2BClickTracker />}
              {/* Meta Pixel / Clarity: consent changes + one Meta PageView per route change. */}
              {gtmEnabled() && hasConsentTags() && <ConsentTags />}
            </CartCountProvider>
          </AuthProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}

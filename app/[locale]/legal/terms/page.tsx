import { getTranslations, setRequestLocale } from "next-intl/server";
import MobileTermsLayout from "@/components/MobileTermsLayout";
import AppChrome from "@/components/AppChrome";
import { localizedMetadata } from "@/lib/pageMetadata";

export const generateMetadata = localizedMetadata("Footer.termsOfService", { descriptionKey: "Meta.termsDescription" });

// Static across all 29 locales: this page has no user-specific content and no
// data fetch, so it should be built once rather than rendered per request.
// setRequestLocale is what makes that possible — see the note in the locale
// layout for why next-intl otherwise forces a dynamic render.
export default async function TermsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale });
  // One layout for every width — it used to be phone-only, so the footer's
  // Terms link opened a blank page on desktop. Desktop header only: phones
  // keep the layout's own sub-page bar.
  return (
    <AppChrome>
      <MobileTermsLayout title={t("Footer.termsOfService")} languageNote={locale === "en" ? null : t("Meta.termsLanguageNote")} />
    </AppChrome>
  );
}

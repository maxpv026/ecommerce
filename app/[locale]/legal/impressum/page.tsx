import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Building2, Mail, MessageCircle } from "lucide-react";
import { Link } from "@/i18n/navigation";
import AppChrome from "@/components/AppChrome";
import { legalEntity } from "@/lib/legalEntity";

type ImpressumProps = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: ImpressumProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "LegalNotice" });
  return {
    title: { absolute: t("metaTitle") },
    description: t("metaDescription"),
  };
}

/**
 * /legal/impressum — who runs the shop (Impressum / legal notice).
 *
 * Shows only what lib/legalEntity holds, i.e. what the shop already prints
 * on its payment details, invoices and contact pages. Fields the owner has
 * not supplied (managing director, legal form, register court/authority,
 * postal code, telephone) are left out — never a placeholder — and listed
 * in lib/legalEntity's header so they are added there, once.
 */
const CARD = "rounded-[20px] border border-slate-900/[.07] bg-white/60 dark:border-white/[.08] dark:bg-white/[.03]";
const DT = "text-[11.5px] font-semibold uppercase tracking-[.07em] text-slate-500 dark:text-slate-400";
const DD = "m-0 mt-1 text-[15px] leading-[1.55] text-slate-900 [overflow-wrap:anywhere] dark:text-slate-100";
const LINK = "font-medium text-cyan-700 hover:underline dark:text-cyan-400";

export default async function ImpressumPage({ params }: ImpressumProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("LegalNotice");
  const entity = legalEntity();

  return (
    <AppChrome mobileTopBar>
      <div className="relative mx-auto w-full max-w-[960px] px-5 pb-12 pt-8 sm:px-8 md:pb-20 md:pt-14" data-impressum>
        <header className="max-w-[720px]">
          <p className="m-0 text-[12px] font-semibold uppercase tracking-[.09em] text-cyan-700 dark:text-cyan-400">{t("kicker")}</p>
          <h1 className="m-0 mt-3 text-balance text-[30px] font-semibold leading-[1.1] tracking-[-.04em] text-slate-900 sm:text-[40px] dark:text-white">
            {t("title")}
          </h1>
          <p className="m-0 mt-4 text-pretty text-[15.5px] leading-[1.65] text-slate-600 dark:text-slate-300">{t("intro")}</p>
        </header>

        <div className="mt-10 grid gap-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <section className={`${CARD} p-6 md:p-7`} aria-labelledby="impressum-provider" data-impressum-provider>
            <h2 id="impressum-provider" className="m-0 flex items-center gap-2 text-[16px] font-semibold tracking-[-.02em] text-slate-900 dark:text-white">
              <Building2 size={17} strokeWidth={1.8} aria-hidden className="text-cyan-700 dark:text-cyan-400" />
              {t("providerHeading")}
            </h2>
            <p className="m-0 mt-5 text-[17px] font-semibold tracking-[-.02em] text-slate-900 dark:text-white" data-impressum-name>
              {entity.name}
            </p>
            <dl className="m-0 mt-4 grid gap-4">
              <div>
                <dt className={DT}>{t("addressLabel")}</dt>
                <dd className={DD} data-impressum-address>{entity.registeredAddress}</dd>
              </div>
              <div>
                <dt className={DT}>{t("registrationLabel")}</dt>
                <dd className={`${DD} tabular-nums`} data-impressum-registration>{entity.registrationNumber}</dd>
              </div>
              {entity.vatId && (
                <div>
                  <dt className={DT}>{t("vatLabel")}</dt>
                  <dd className={`${DD} tabular-nums`} data-impressum-vat>{entity.vatId}</dd>
                </div>
              )}
            </dl>
          </section>

          {/* Inside [data-contact-location]: B2BClickTracker reports the mailto / wa.me clicks once. */}
          <section className={`${CARD} p-6 md:p-7`} aria-labelledby="impressum-contact" data-impressum-contact data-contact-location="impressum">
            <h2 id="impressum-contact" className="m-0 flex items-center gap-2 text-[16px] font-semibold tracking-[-.02em] text-slate-900 dark:text-white">
              <Mail size={17} strokeWidth={1.8} aria-hidden className="text-cyan-700 dark:text-cyan-400" />
              {t("contactHeading")}
            </h2>
            <dl className="m-0 mt-5 grid gap-4">
              <div>
                <dt className={DT}>{t("emailLabel")}</dt>
                <dd className={`${DD} flex flex-col items-start gap-1`}>
                  {entity.emails.map((email) => (
                    <a key={email} href={`mailto:${email}`} className={LINK}>
                      {email}
                    </a>
                  ))}
                </dd>
              </div>
              {entity.whatsapp && entity.whatsappHref && (
                <div>
                  <dt className={DT}>{t("whatsappLabel")}</dt>
                  <dd className={DD}>
                    <a href={entity.whatsappHref} target="_blank" rel="noopener noreferrer" className={`${LINK} inline-flex items-center gap-1.5 tabular-nums`} data-impressum-whatsapp>
                      <MessageCircle size={15} strokeWidth={2} aria-hidden />
                      {entity.whatsapp}
                    </a>
                  </dd>
                </div>
              )}
            </dl>
          </section>
        </div>

        <nav className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13.5px]" aria-label={t("moreHeading")}>
          <span className="text-slate-500 dark:text-slate-400">{t("moreHeading")}:</span>
          <Link href="/legal/terms" className={LINK}>{t("termsLink")}</Link>
          <Link href="/shipping" className={LINK}>{t("shippingLink")}</Link>
          <Link href="/about" className={LINK}>{t("aboutLink")}</Link>
        </nav>
      </div>
    </AppChrome>
  );
}

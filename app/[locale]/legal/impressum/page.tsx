import type { ReactNode } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Building2, Landmark, Mail, MessageCircle, Phone, Truck } from "lucide-react";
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

const CARD = "rounded-[20px] border border-slate-900/[.07] bg-white/60 dark:border-white/[.08] dark:bg-white/[.03]";
const H2 = "m-0 flex items-center gap-2 text-[16px] font-semibold tracking-[-.02em] text-slate-900 dark:text-white";
const ICON = "flex-none text-cyan-700 dark:text-cyan-400";
const DT = "text-[11.5px] font-semibold uppercase tracking-[.07em] text-slate-500 dark:text-slate-400";
const DD = "m-0 mt-1 text-[15px] leading-[1.55] text-slate-900 [overflow-wrap:anywhere] dark:text-slate-100";
const LINK = "font-medium text-cyan-700 hover:underline max-md:inline-flex max-md:min-h-10 max-md:items-center dark:text-cyan-400";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className={DT}>{label}</dt>
      <dd className={DD}>{children}</dd>
    </div>
  );
}

/**
 * /legal/impressum — who runs the shop (Impressum / legal notice, structured
 * after § 5 DDG: provider, representative, contact, register, VAT ID).
 *
 * Every value is register data from lib/companyEntity or a contact channel
 * the shop really uses; the messages only hold labels and the legal form.
 */
export default async function ImpressumPage({ params }: ImpressumProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("LegalNotice");
  const entity = legalEntity(locale);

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

        <div className="mt-10 grid gap-4 md:grid-cols-2">
          <section className={`${CARD} p-6 md:p-7`} aria-labelledby="impressum-provider" data-impressum-provider>
            <h2 id="impressum-provider" className={H2}>
              <Building2 size={17} strokeWidth={1.8} aria-hidden className={ICON} />
              {t("providerHeading")}
            </h2>
            <p className="m-0 mt-5 text-[17px] font-semibold tracking-[-.02em] text-slate-900 dark:text-white" data-impressum-name>
              {entity.name}
            </p>
            <dl className="m-0 mt-4 grid gap-4">
              <Row label={t("nameBgLabel")}>
                <span lang="bg">{entity.nameBg}</span> ({entity.nameEood})
              </Row>
              <Row label={t("legalFormLabel")}>{t("legalForm")}</Row>
              <Row label={t("addressLabel")}>
                <span data-impressum-address>{entity.registeredAddress}</span>
              </Row>
              <Row label={t("directorLabel")}>
                <span data-impressum-director>{entity.managingDirector}</span>
              </Row>
            </dl>
          </section>

          <div className="grid content-start gap-4">
            <section className={`${CARD} p-6 md:p-7`} aria-labelledby="impressum-register" data-impressum-register>
              <h2 id="impressum-register" className={H2}>
                <Landmark size={17} strokeWidth={1.8} aria-hidden className={ICON} />
                {t("registerHeading")}
              </h2>
              <dl className="m-0 mt-5 grid gap-4">
                <Row label={t("registerLabel")}>
                  {t("registerName")}
                  {locale !== "bg" && (
                    <span className="block text-[13px] text-slate-500 dark:text-slate-400" lang="bg">
                      {entity.registerBg}
                    </span>
                  )}
                </Row>
                <Row label={t("registrationLabel")}>
                  <span className="tabular-nums" data-impressum-registration>
                    UIC / EIK: {entity.uic}
                  </span>
                </Row>
                <Row label={t("vatLabel")}>
                  <span className="tabular-nums" data-impressum-vat>
                    VAT ID: {entity.vatId}
                  </span>
                </Row>
              </dl>
            </section>

            {/* Inside [data-contact-location]: B2BClickTracker reports the mailto / tel / wa.me clicks once. */}
            <section className={`${CARD} p-6 md:p-7`} aria-labelledby="impressum-contact" data-impressum-contact data-contact-location="impressum">
              <h2 id="impressum-contact" className={H2}>
                <Mail size={17} strokeWidth={1.8} aria-hidden className={ICON} />
                {t("contactHeading")}
              </h2>
              <dl className="m-0 mt-5 grid gap-4">
                <Row label={t("emailLabel")}>
                  <span className="flex flex-col items-start gap-1 max-md:gap-0">
                    {entity.emails.map((email) => (
                      <a key={email} href={`mailto:${email}`} className={LINK}>
                        {email}
                      </a>
                    ))}
                  </span>
                </Row>
                {entity.whatsapp && entity.whatsappHref && (
                  <Row label={t("phoneLabel")}>
                    <span className="flex flex-wrap items-center gap-x-5 gap-y-1 max-md:gap-y-0">
                      <a href={`tel:${entity.whatsapp.replace(/\s/g, "")}`} className={`${LINK} inline-flex items-center gap-1.5 tabular-nums`} data-impressum-phone>
                        <Phone size={15} strokeWidth={2} aria-hidden />
                        {entity.whatsapp}
                      </a>
                      <a href={entity.whatsappHref} target="_blank" rel="noopener noreferrer" className={`${LINK} inline-flex items-center gap-1.5`} data-impressum-whatsapp>
                        <MessageCircle size={15} strokeWidth={2} aria-hidden />
                        WhatsApp
                      </a>
                    </span>
                  </Row>
                )}
              </dl>
            </section>
          </div>
        </div>

        <section className={`${CARD} mt-4 p-6 md:p-7`} aria-labelledby="impressum-warehouse" data-impressum-warehouse>
          <h2 id="impressum-warehouse" className={H2}>
            <Truck size={17} strokeWidth={1.8} aria-hidden className={ICON} />
            {t("warehouseHeading")}
          </h2>
          <p className="m-0 mt-3 text-pretty text-[14.5px] leading-[1.65] text-slate-600 dark:text-slate-300">{t("warehouseBody")}</p>
          <p className="m-0 mt-2 text-pretty text-[14.5px] leading-[1.65] text-slate-600 dark:text-slate-300">{t("b2bNote")}</p>
        </section>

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

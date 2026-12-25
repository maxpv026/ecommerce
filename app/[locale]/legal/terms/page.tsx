import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import AppChrome from "@/components/AppChrome";
import { legalEntity } from "@/lib/legalEntity";
import { UIC_LINE, VAT_LINE } from "@/lib/companyEntity";

type TermsProps = { params: Promise<{ locale: string }> };

/** The date of the text below — change it with the text. */
const UPDATED = "2026-12-25";
/** Languages with their own TermsPage text; the rest read the English terms, marked as such. */
const NATIVE_TEXT = new Set(["en", "de", "pl", "cs", "uk"]);

/** TermsPage.<id>Title + TermsPage.<id>Items, in order; numbered on the page. */
const SECTIONS = ["scope", "fgas", "order", "price", "shipping", "cylinder", "returns", "liability", "law"] as const;

export async function generateMetadata({ params }: TermsProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  const native = NATIVE_TEXT.has(locale);
  return {
    title: { absolute: native ? t("TermsPage.metaTitle") : `${t("Footer.termsOfService")} | My Energy` },
    description: native ? t("TermsPage.metaDescription") : t("Meta.termsDescription"),
  };
}

const CARD = "rounded-[20px] border border-slate-900/[.07] bg-white/60 dark:border-white/[.08] dark:bg-white/[.03]";
const H2 = "m-0 text-balance text-[18px] font-semibold tracking-[-.02em] text-slate-900 dark:text-white";
const P = "m-0 text-pretty text-[14.5px] leading-[1.65] text-slate-600 dark:text-slate-300";
const LINK = "font-medium text-cyan-700 hover:underline dark:text-cyan-400";

/**
 * /legal/terms — the B2B General Terms & Conditions (Bulgarian law). The
 * seller block is lib/companyEntity; the rules restate what the shop does:
 * a site order is a non-binding request, the proforma carries the exact ADR
 * cost, payment is by bank transfer after the buyer approves it.
 */
export default async function TermsPage({ params }: TermsProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("TermsPage");
  const native = NATIVE_TEXT.has(locale);
  const languageNote = native ? null : (await getTranslations("Meta"))("termsLanguageNote");
  const title = native ? t("title") : (await getTranslations("Footer"))("termsOfService");
  const entity = legalEntity(native ? locale : "en");
  const date = new Intl.DateTimeFormat(native ? locale : "en", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${UPDATED}T12:00:00Z`));

  return (
    <AppChrome mobileTopBar>
      <div className="relative mx-auto w-full max-w-[880px] px-5 pb-12 pt-8 sm:px-8 md:pb-20 md:pt-14" data-terms-page>
        <header>
          <h1 className="m-0 text-balance text-[30px] font-semibold leading-[1.1] tracking-[-.04em] text-slate-900 sm:text-[40px] dark:text-white">{title}</h1>
          {languageNote && (
            <p className="m-0 mt-4 rounded-[12px] bg-slate-900/[.04] px-3.5 py-2.5 text-[13px] leading-[1.5] text-slate-700 dark:bg-white/[.05] dark:text-slate-200" data-terms-language-note>
              {languageNote}
            </p>
          )}
        </header>

        <div lang={native ? locale : "en"}>
          <p className="m-0 mt-4 text-pretty text-[15.5px] leading-[1.65] text-slate-600 dark:text-slate-300">{t("intro")}</p>
          <p className="m-0 mt-2 text-[13px] text-slate-500 dark:text-slate-400" data-terms-updated>
            {t("updated", { date })}
          </p>

          <section className={`${CARD} mt-8 p-6 md:p-7`} aria-labelledby="terms-seller" data-terms-seller data-contact-location="terms">
            <h2 id="terms-seller" className={H2}>{t("sellerTitle")}</h2>
            <p className="m-0 mt-3 text-[14.5px] leading-[1.65] text-slate-900 dark:text-slate-100">
              <strong className="font-semibold">{entity.name}</strong> (<span lang="bg">{entity.nameBg}</span>)
              <span className="block">{entity.registeredAddress}</span>
              <span className="block tabular-nums">
                {UIC_LINE} · {VAT_LINE}
              </span>
              <span className="block">
                <a href={`mailto:${entity.emails[0]}`} className={LINK}>{entity.emails[0]}</a>
                {" · "}
                <Link href="/legal/impressum" className={LINK}>{t("impressumLink")}</Link>
              </span>
            </p>
          </section>

          {SECTIONS.map((id, i) => (
            <section key={id} className={`${CARD} mt-4 p-6 md:p-7`} aria-labelledby={`terms-${id}`} data-terms-section={id}>
              <h2 id={`terms-${id}`} className={H2}>
                {i + 1}. {t(`${id}Title`)}
              </h2>
              <ol className="m-0 mt-3 grid list-none gap-3 p-0">
                {(t.raw(`${id}Items`) as string[]).map((item, n) => (
                  <li key={n} className="grid grid-cols-[30px_minmax(0,1fr)] gap-2">
                    <span className="text-[13px] leading-[1.83] tabular-nums text-slate-500 dark:text-slate-400">
                      {i + 1}.{n + 1}
                    </span>
                    <p className={P}>{item}</p>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      </div>
    </AppChrome>
  );
}

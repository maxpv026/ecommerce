import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ShieldCheck } from "lucide-react";
import { Link } from "@/i18n/navigation";
import AppChrome from "@/components/AppChrome";
import { legalEntity } from "@/lib/legalEntity";
import { GA4_ID } from "@/lib/analytics";
import { ADS_TAG_ID } from "@/lib/adsConversions";
import { CLARITY_ID } from "@/lib/consentTags";

type PrivacyProps = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: PrivacyProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "PrivacyPage" });
  return { title: { absolute: t("metaTitle") }, description: t("metaDescription") };
}

/** The date of the text below — change it with the text. */
const UPDATED = "2026-12-14";
/** Locales with their own PrivacyPage text; the rest fall back to English, so their date is English too. */
const NATIVE_TEXT = new Set(["en", "de", "pl", "cs", "uk"]);

/**
 * Who receives personal data, in the order the policy lists them. Names are
 * not translated; what each one does is (PrivacyPage.proc_<id>). Every entry
 * is a flow the code really has:
 *   vercel   — hosting (this app), Vercel Blob (F-Gas documents, avatars)
 *   supabase — the PostgreSQL database (DATABASE_URL)
 *   resend   — transactional email (lib/email, RESEND_API_KEY)
 *   openai   — F-Gas certificate reading (gpt-4o vision) and the AI features
 *   google   — GA4 + Google Ads tags (consent mode), Google sign-in (AUTH_GOOGLE_ID)
 *   clarity  — Microsoft Clarity, analytics consent only (lib/consentTags)
 *   telegram — internal order / quote / certificate alerts (lib/telegram)
 *   carriers — ADR carriers (lib/shipping)
 *   whatsapp — only when the visitor opens a chat (wa.me links)
 *   vies     — VAT ID validation (lib/vies)
 *   bank     — incoming bank transfers (lib/bankTransfer)
 * Meta Pixel is not listed: it is off while NEXT_PUBLIC_META_PIXEL_ID is unset.
 */
const RECIPIENTS = [
  { id: "vercel", name: "Vercel" },
  { id: "supabase", name: "Supabase" },
  { id: "resend", name: "Resend" },
  { id: "openai", name: "OpenAI" },
  { id: "google", name: "Google" },
  { id: "clarity", name: "Microsoft Clarity" },
  { id: "telegram", name: "Telegram" },
  { id: "carriers", name: "ADR" },
  { id: "whatsapp", name: "WhatsApp" },
  { id: "vies", name: "VIES" },
  { id: "bank", name: "UniCredit Bulbank" },
] as const;

const SECTIONS = ["data", "purposes", "cookies", "recipients", "transfers", "automated", "retention", "rights", "required"] as const;

const CARD = "rounded-[20px] border border-slate-900/[.07] bg-white/60 dark:border-white/[.08] dark:bg-white/[.03]";
const H2 = "m-0 text-[18px] font-semibold tracking-[-.02em] text-slate-900 dark:text-white";
const P = "m-0 mt-3 text-pretty text-[14.5px] leading-[1.65] text-slate-600 dark:text-slate-300";
const LI = "text-[14.5px] leading-[1.6] text-slate-600 dark:text-slate-300";
const LINK = "font-medium text-cyan-700 hover:underline dark:text-cyan-400";

/**
 * /legal/privacy — the privacy policy (GDPR Art. 13). The controller block is
 * lib/legalEntity, the same as /legal/impressum; the tag ids are the ones the
 * site loads (lib/analytics, lib/adsConversions, lib/consentTags).
 */
export default async function PrivacyPage({ params }: PrivacyProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("PrivacyPage");
  const entity = legalEntity();
  const email = entity.emails[0];
  const tagIds = [
    GA4_ID ? `Google Analytics 4: ${GA4_ID}` : null,
    `Google Ads: ${ADS_TAG_ID}`,
    CLARITY_ID ? `Microsoft Clarity: ${CLARITY_ID}` : null,
  ].filter(Boolean);

  const paragraphs = (key: string) =>
    t(key, { email, name: entity.name })
      .split("\n\n")
      .map((para) => (
        <p key={para.slice(0, 40)} className={P}>
          {para}
        </p>
      ));
  const items = (key: string) => (
    <ul className="m-0 mt-3 grid list-disc gap-2 pl-5 marker:text-slate-400">
      {(t.raw(key) as string[]).map((item) => (
        <li key={item.slice(0, 40)} className={LI}>
          {item}
        </li>
      ))}
    </ul>
  );

  return (
    <AppChrome mobileTopBar>
      <div className="relative mx-auto w-full max-w-[880px] px-5 pb-12 pt-8 sm:px-8 md:pb-20 md:pt-14" data-privacy-page>
        <header>
          <p className="m-0 text-[12px] font-semibold uppercase tracking-[.09em] text-cyan-700 dark:text-cyan-400">{t("kicker")}</p>
          <h1 className="m-0 mt-3 text-balance text-[30px] font-semibold leading-[1.1] tracking-[-.04em] text-slate-900 sm:text-[40px] dark:text-white">{t("title")}</h1>
          <p className="m-0 mt-4 text-pretty text-[15.5px] leading-[1.65] text-slate-600 dark:text-slate-300">{t("intro")}</p>
          <p className="m-0 mt-2 text-[13px] text-slate-500 dark:text-slate-400" data-privacy-updated>
            {t("updated", {
              date: new Intl.DateTimeFormat(NATIVE_TEXT.has(locale) ? locale : "en", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${UPDATED}T12:00:00Z`)),
            })}
          </p>
        </header>

        <section className={`${CARD} mt-8 p-6 md:p-7`} aria-labelledby="privacy-controller" data-privacy-controller data-contact-location="privacy">
          <h2 id="privacy-controller" className={`${H2} flex items-center gap-2`}>
            <ShieldCheck size={17} strokeWidth={1.8} aria-hidden className="text-cyan-700 dark:text-cyan-400" />
            {t("controllerTitle")}
          </h2>
          <p className="m-0 mt-4 text-[15px] leading-[1.6] text-slate-900 dark:text-slate-100">
            <strong className="font-semibold">{entity.name}</strong>
            <span className="block">{entity.registeredAddress}</span>
            <span className="block tabular-nums">
              {t("registrationLabel")}: {entity.registrationNumber}
              {entity.vatId ? ` · ${t("vatLabel")}: ${entity.vatId}` : ""}
            </span>
            <span className="block">
              {entity.emails.map((e, i) => (
                <span key={e}>
                  {i > 0 && " · "}
                  <a href={`mailto:${e}`} className={LINK}>{e}</a>
                </span>
              ))}
              {entity.whatsapp && entity.whatsappHref && (
                <>
                  {" · WhatsApp "}
                  <a href={entity.whatsappHref} target="_blank" rel="noopener noreferrer" data-contact-location="privacy" data-privacy-whatsapp className={`${LINK} tabular-nums`}>{entity.whatsapp}</a>
                </>
              )}
            </span>
          </p>
          {paragraphs("controllerBody")}
          <p className="m-0 mt-3 text-[13px]">
            <Link href="/legal/impressum" className={LINK}>{t("impressumLink")}</Link>
          </p>
        </section>

        {SECTIONS.map((key) => (
          <section key={key} className={`${CARD} mt-4 p-6 md:p-7`} aria-labelledby={`privacy-${key}`} data-privacy-section={key}>
            <h2 id={`privacy-${key}`} className={H2}>{t(`${key}Title`)}</h2>
            {t.has(`${key}Body`) && paragraphs(`${key}Body`)}
            {t.has(`${key}Items`) && items(`${key}Items`)}
            {key === "cookies" && (
              <p className="m-0 mt-3 text-[13px] text-slate-500 dark:text-slate-400" data-privacy-tag-ids>
                {tagIds.join(" · ")}
              </p>
            )}
            {key === "recipients" && (
              <dl className="m-0 mt-4 grid gap-3" data-privacy-recipients>
                {RECIPIENTS.map((r) => (
                  <div key={r.id} className="grid gap-0.5 sm:grid-cols-[170px_minmax(0,1fr)] sm:gap-4">
                    <dt className="text-[14px] font-semibold text-slate-900 dark:text-white">{r.id === "carriers" ? t("carriersName") : r.name}</dt>
                    <dd className="m-0 text-[14px] leading-[1.6] text-slate-600 dark:text-slate-300">{t(`proc_${r.id}`)}</dd>
                  </div>
                ))}
              </dl>
            )}
            {t.has(`${key}After`) && paragraphs(`${key}After`)}
          </section>
        ))}
      </div>
    </AppChrome>
  );
}

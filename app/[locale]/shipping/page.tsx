import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowRight, FileText, Mail, MessageCircle, RotateCcw, ShieldCheck, Truck } from "lucide-react";
import { Link } from "@/i18n/navigation";
import AppChrome from "@/components/AppChrome";
import { getProducts } from "@/lib/data";
import { ADR_SHIPPING_EUR } from "@/lib/cart";
import { CYLINDER_DEPOSIT_EUR } from "@/lib/pricing";
import { CONTACT_EMAILS } from "@/lib/brand";
import { keepUnits } from "@/lib/keepUnits";
import { countryName } from "@/lib/countries";
import { LOCALE_COUNTRY } from "@/lib/quoteRequest";
import { TRANSIT, transitRange } from "@/lib/transit";
import { adPriceOptions } from "@/lib/pdpContent";
import { adminWhatsAppLink, hasAdminWhatsApp } from "@/lib/whatsapp";

type ShippingProps = { params: Promise<{ locale: string }> };

/** The catalogue decides the deposit and the tax-inclusive sizes; it is tagged, so a change expires this page too. */
export const revalidate = 300;

/**
 * The figures this page quotes, from the catalogue — not from the copy:
 *  • the cylinder deposit (Product.cylinderDeposit; the shop constant only
 *    if sizes ever disagree, so the page never names a figure no row has);
 *  • the sizes sold without VAT with delivery at carrier rates
 *    (Product.taxInclusive — lib/cart's deliverySeparate);
 *  • the flat ADR freight the cart adds to other lines (lib/cart).
 */
async function terms(locale: string) {
  const [products, format, tPack] = await Promise.all([
    getProducts(),
    getFormatter({ locale }),
    getTranslations({ locale, namespace: "Pack" }),
  ]);
  const money = (v: number) => format.number(v, adPriceOptions(v));
  const deposits = [...new Set(products.map((p) => p.cylinderDeposit).filter((d) => d > 0))];
  const deposit = money(deposits.length === 1 ? deposits[0] : CYLINDER_DEPOSIT_EUR);
  const inclusive = products
    .filter((p) => p.taxInclusive)
    .sort((a, b) => a.name.localeCompare(b.name) || a.weightKg - b.weightKg)
    .map((p) => `${p.name} ${keepUnits(tPack("weight", { kg: format.number(p.weightKg, { maximumFractionDigits: 2 }) }))}`);
  const inclusiveNames = inclusive.length > 0 ? format.list(inclusive, { type: "conjunction" }) : null;
  return { deposit, inclusiveNames, adrFee: money(ADR_SHIPPING_EUR) };
}

export async function generateMetadata({ params }: ShippingProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "ShippingPage" });
  const { deposit } = await terms(locale);
  return {
    title: { absolute: t("metaTitle") },
    description: t("metaDescription", { deposit }),
  };
}

const CARD = "rounded-[20px] border border-slate-900/[.07] bg-white/60 dark:border-white/[.08] dark:bg-white/[.03]";
const H2 = "m-0 text-balance text-[19px] font-semibold leading-[1.25] tracking-[-.025em] text-slate-900 dark:text-white";
const P = "m-0 mt-3 text-pretty text-[14.5px] leading-[1.65] text-slate-600 dark:text-slate-300";
const ICON = "inline-flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-cyan-600/[.1] text-cyan-700 dark:bg-cyan-400/[.12] dark:text-cyan-300";
const LINK = "font-medium text-cyan-700 hover:underline dark:text-cyan-400";

/**
 * /shipping — ADR delivery & cylinder return terms. Linked from the footer,
 * the product page and checkout. Every sentence restates a rule the shop
 * already applies (lib/cart, lib/vat, lib/actions/cylinderReturn, the F-Gas
 * flow); the transit times are the estimates of lib/transit.
 */
export default async function ShippingPage({ params }: ShippingProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("ShippingPage");
  const { deposit, inclusiveNames, adrFee } = await terms(locale);
  // The reader's own country first (static page: by language).
  const own = LOCALE_COUNTRY[locale];
  const transit = [...TRANSIT].sort((a, b) => Number(b.country === own) - Number(a.country === own));
  const waHref = hasAdminWhatsApp() ? adminWhatsAppLink(t("waMessage")) : null;

  return (
    <AppChrome mobileTopBar>
      <div className="relative mx-auto w-full max-w-[1040px] px-5 pb-12 pt-8 sm:px-8 md:pb-20 md:pt-14" data-shipping-page>
        <header className="max-w-[760px]">
          <p className="m-0 text-[12px] font-semibold uppercase tracking-[.09em] text-cyan-700 dark:text-cyan-400">{t("kicker")}</p>
          <h1 className="m-0 mt-3 text-balance text-[30px] font-semibold leading-[1.1] tracking-[-.04em] text-slate-900 sm:text-[40px] dark:text-white">
            {t("title")}
          </h1>
          <p className="m-0 mt-4 text-pretty text-[15.5px] leading-[1.65] text-slate-600 sm:text-[17px] dark:text-slate-300">{t("intro")}</p>
        </header>

        <div className="mt-10 grid gap-4">
          <section className={`${CARD} p-6 md:p-7`} aria-labelledby="ship-dispatch" data-shipping-section="dispatch">
            <div className="flex items-start gap-4">
              <span className={ICON}><Truck size={19} strokeWidth={1.8} aria-hidden /></span>
              <div className="min-w-0">
                <h2 id="ship-dispatch" className={H2}>{t("dispatchTitle")}</h2>
                <p className={P}>{t("dispatchBody")}</p>
                <h3 className="m-0 mt-5 text-[15px] font-semibold tracking-[-.02em] text-slate-900 dark:text-white">{t("transitTitle")}</h3>
                <table className="mt-3 w-full max-w-[520px] border-collapse text-left text-[14.5px]" data-shipping-transit>
                  <thead>
                    <tr className="border-b border-slate-900/[.12] text-[12px] font-semibold text-slate-500 dark:border-white/[.14] dark:text-slate-400">
                      <th scope="col" className="py-2 pr-4 font-semibold">{t("transitCountry")}</th>
                      <th scope="col" className="py-2 font-semibold">{t("transitDays")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transit.map((row) => (
                      <tr key={row.country} className="border-b border-slate-900/[.07] dark:border-white/[.08]" data-transit={row.country}>
                        <th scope="row" className="py-2.5 pr-4 font-medium text-slate-900 dark:text-white">{countryName(row.country, locale)}</th>
                        <td className="py-2.5 font-semibold tabular-nums text-slate-900 dark:text-white">{transitRange(row)}</td>
                      </tr>
                    ))}
                    <tr>
                      <th scope="row" className="py-2.5 pr-4 font-medium text-slate-900 dark:text-white">{t("transitOther")}</th>
                      <td className="py-2.5 text-slate-600 dark:text-slate-300">{t("transitOtherDays")}</td>
                    </tr>
                  </tbody>
                </table>
                <p className="m-0 mt-3 text-pretty text-[13.5px] leading-[1.6] text-slate-500 dark:text-slate-400" data-shipping-transit-note>{t("transitNote")}</p>
                {inclusiveNames && <p className={P} data-shipping-carrier-rates>{t("dispatchCarrierRates", { products: inclusiveNames })}</p>}
                <p className={P}>{t("dispatchOther", { fee: adrFee })}</p>
              </div>
            </div>
          </section>

          <section className={`${CARD} p-6 md:p-7`} aria-labelledby="ship-deposit" data-shipping-section="deposit">
            <div className="flex items-start gap-4">
              <span className={ICON}><RotateCcw size={19} strokeWidth={1.8} aria-hidden /></span>
              <div className="min-w-0">
                <h2 id="ship-deposit" className={H2}>{t("depositTitle", { deposit })}</h2>
                <p className={P}>{t("depositBody", { deposit })}</p>
                <h3 className="m-0 mt-6 text-[15px] font-semibold tracking-[-.02em] text-slate-900 dark:text-white">{t("returnTitle")}</h3>
                <ol className="m-0 mt-3 grid list-none gap-2.5 p-0" data-shipping-return-steps>
                  {(["returnStep1", "returnStep2", "returnStep3", "returnStep4"] as const).map((key, i) => (
                    <li key={key} className="flex items-start gap-3 text-[14.5px] leading-[1.6] text-slate-600 dark:text-slate-300">
                      <span className="mt-px inline-flex h-6 w-6 flex-none items-center justify-center rounded-full bg-slate-900/[.06] text-[12px] font-semibold tabular-nums text-slate-700 dark:bg-white/[.08] dark:text-slate-200">
                        {i + 1}
                      </span>
                      <span className="min-w-0">{t(key)}</span>
                    </li>
                  ))}
                </ol>
                <p className={P}>{t("returnGuest")}</p>
                <Link href="/profile" className={`${LINK} mt-3 inline-flex items-center gap-1.5 text-[14px]`}>
                  {t("returnCta")}
                  <ArrowRight size={15} aria-hidden />
                </Link>
              </div>
            </div>
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className={`${CARD} p-6 md:p-7`} aria-labelledby="ship-vat" data-shipping-section="vat">
              <div className="flex items-start gap-4">
                <span className={ICON}><FileText size={19} strokeWidth={1.8} aria-hidden /></span>
                <div className="min-w-0">
                  <h2 id="ship-vat" className={H2}>{t("vatTitle")}</h2>
                  {inclusiveNames && <p className={P} data-shipping-vat-zero>{t("vatZero", { products: inclusiveNames })}</p>}
                  <p className={P}>{t("vatOther")}</p>
                  <p className={P}>{t("vatInvoice")}</p>
                </div>
              </div>
            </section>

            <section className={`${CARD} p-6 md:p-7`} aria-labelledby="ship-fgas" data-shipping-section="fgas">
              <div className="flex items-start gap-4">
                <span className={ICON}><ShieldCheck size={19} strokeWidth={1.8} aria-hidden /></span>
                <div className="min-w-0">
                  <h2 id="ship-fgas" className={H2}>{t("fgasTitle")}</h2>
                  <p className={P}>{t("fgasBody")}</p>
                  <ul className="m-0 mt-3 grid list-disc gap-2 pl-5 text-[14.5px] leading-[1.6] text-slate-600 marker:text-slate-400 dark:text-slate-300">
                    <li>{t("fgasUpload")}</li>
                    <li>{t("fgasWhatsapp")}</li>
                  </ul>
                  <p className={P}>{t("fgasAfter")}</p>
                </div>
              </div>
            </section>
          </div>

          {/* Inside [data-contact-location]: B2BClickTracker reports the wa.me / mailto clicks once. */}
          <section
            className={`${CARD} flex flex-col gap-5 p-6 md:flex-row md:items-center md:justify-between md:p-7`}
            aria-labelledby="ship-contact"
            data-shipping-section="contact"
            data-contact-location="shipping"
          >
            <div className="min-w-0">
              <h2 id="ship-contact" className={H2}>{t("contactTitle")}</h2>
              <p className="m-0 mt-2 text-[14.5px] leading-[1.6] text-slate-600 dark:text-slate-300">{t("contactBody")}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {waHref && (
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl border border-[#128C4B]/35 bg-white/60 px-4 py-2.5 text-[14px] font-semibold text-[#0d7a3e] transition-colors hover:border-[#128C4B]/60 hover:bg-[#128C4B]/[.06] dark:border-emerald-400/30 dark:bg-transparent dark:text-emerald-300 dark:hover:bg-emerald-400/[.08]"
                  data-shipping-whatsapp
                >
                  <MessageCircle size={16} strokeWidth={2} aria-hidden />
                  {t("contactWhatsapp")}
                </a>
              )}
              <a
                href={`mailto:${CONTACT_EMAILS[0]}`}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-900/[.12] px-4 py-2.5 text-[14px] font-semibold text-slate-900 transition-colors hover:bg-slate-900/[.04] dark:border-white/[.14] dark:text-white dark:hover:bg-white/[.06]"
              >
                <Mail size={16} strokeWidth={2} aria-hidden />
                {CONTACT_EMAILS[0]}
              </a>
            </div>
          </section>
        </div>
      </div>
    </AppChrome>
  );
}

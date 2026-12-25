/**
 * The product page's words that exist twice — on screen (ProductDetail, a
 * client component) and in the page's <head> / JSON-LD (the route, a server
 * component): the localized heading, the meta description and the FAQ.
 *
 * One builder for both, so the FAQPage structured data can never say
 * something the visible FAQ doesn't (Google requires them to match). Pure:
 * the caller passes its translator (useTranslations / getTranslations on
 * "ProductDetail") and its formatted numbers.
 *
 * Every answer is a fact the shop backs, chosen per product:
 *  • the deposit question only for sizes that carry one;
 *  • VAT: 0% (reverse charge, valid EU VAT ID) for tax-inclusive sizes (lib/cart), the
 *    per-buyer treatment (lib/vat) for the rest;
 *  • F-Gas only for gases that need a certificate (lib/fgasSubstances);
 *  • dispatch: in stock vs on order (lib/waitlist);
 *  • documents: an SDS download only when one is on file (lib/productDocuments);
 *    the batch CoA is always "on request" — no CoA file exists.
 *  • ADR delivery: at carrier rates and paid separately only for tax-inclusive
 *    sizes; other cart lines carry the flat ADR freight (lib/cart).
 * Transit times are the estimates of lib/transit, for sizes on the shelf.
 */

import { cylinderGasPrice } from "@/lib/pricing";
import { isPurchasable, isQuoteOnly, leadTimeOf } from "@/lib/waitlist";
import { requiresFgasCertificate } from "@/lib/fgasSubstances";
import { productDocument } from "@/lib/productDocuments";
import { keepUnits } from "@/lib/keepUnits";
import { ADR_SHIPPING_EUR } from "@/lib/cart";
import { transitValues } from "@/lib/transit";
import type { StoreProduct } from "@/lib/data";
import type { NumberFormatOptions } from "next-intl";

export type PdpTranslator = (key: string, values?: Record<string, string | number>) => string;

export interface PdpFacts {
  /** "R-134a" */
  name: string;
  /** "12 kg" / "12 кг" (Pack.weight) */
  size: string;
  /** "329 €" — net, narrow symbol, no ",00" on whole euros; null when not priced. */
  price: string | null;
  /** "15 €"; null when the size carries no deposit. */
  deposit: string | null;
  taxInclusive: boolean;
  /** On the shelf: can go in the cart. */
  inStock: boolean;
  /** Priced but off the shelf: quote request, lead time below. */
  onOrder: boolean;
  leadDays: number;
  fgas: boolean;
  sds: boolean;
  /** The cart's flat ADR freight ("48 €"), for sizes that are not delivered at carrier rates. */
  adrFee: string;
}

/** useFormatter().number / getFormatter().number — the same call on both sides. */
export type PdpNumberFormat = (value: number, options: NumberFormatOptions) => string;

/**
 * The facts for one size, from the catalogue row. ProductDetail (client) and
 * the route's <head> / JSON-LD (server) both call this, with their own
 * formatter and "Pack" translator, so the two can't compute different facts.
 */
export function pdpFactsFor(product: StoreProduct, number: PdpNumberFormat, tPack: PdpTranslator): PdpFacts {
  const priced = product.pricePerKg > 0;
  const unitPrice = cylinderGasPrice(product.pricePerKg, product.weightKg);
  return {
    name: product.name,
    size: keepUnits(tPack("weight", { kg: number(product.weightKg, { maximumFractionDigits: 2 }) })),
    price: priced ? number(unitPrice, adPriceOptions(unitPrice)) : null,
    deposit: product.cylinderDeposit > 0 ? number(product.cylinderDeposit, adPriceOptions(product.cylinderDeposit)) : null,
    taxInclusive: product.taxInclusive,
    inStock: isPurchasable(product),
    onOrder: isQuoteOnly(product),
    leadDays: leadTimeOf(product),
    fgas: requiresFgasCertificate(product),
    sds: Boolean(productDocument("sds", product)),
    adrFee: number(ADR_SHIPPING_EUR, adPriceOptions(ADR_SHIPPING_EUR)),
  };
}

/** "Kältemittel R-134a 12 kg" — the H1, the title's head and the Product name in JSON-LD. */
export function pdpHeading(t: PdpTranslator, f: Pick<PdpFacts, "name" | "size">): string {
  return `${t("h1Kind")} ${f.name} ${f.size}`;
}

/** "<heading> – 329 € ohne MwSt. | My Energy" */
export function pdpMetaTitle(t: PdpTranslator, f: PdpFacts): string {
  const heading = pdpHeading(t, f);
  return f.price ? t("metaTitle", { heading, price: f.price }) : t("metaTitleNoPrice", { heading });
}

/** "<heading>: 329 € ohne MwSt. · +15 € Flaschenpfand (rückzahlbar) · auf Lager in Brno (EU) · …" */
export function pdpMetaDescription(t: PdpTranslator, f: PdpFacts): string {
  const parts = [
    f.price && t("metaPrice", { price: f.price }),
    f.deposit && t("metaDeposit", { deposit: f.deposit }),
    f.inStock ? t("metaStock") : f.onOrder ? t("metaOnOrder", { days: f.leadDays }) : null,
    // "at carrier rates" holds only for tax-inclusive sizes (lib/cart: deliverySeparate).
    f.taxInclusive && t("metaShipping"),
    f.fgas && t("metaFgas"),
  ].filter(Boolean);
  return `${pdpHeading(t, f)}: ${parts.join(" · ")}.`;
}

export interface PdpFaqItem {
  id: "adr" | "deposit" | "vat" | "fgas" | "dispatch" | "docs";
  q: string;
  a: string;
}

export function pdpFaq(t: PdpTranslator, f: PdpFacts): PdpFaqItem[] {
  const product = `${f.name} ${f.size}`;
  const items: (PdpFaqItem | null)[] = [
    // Delivery as lib/cart prices it: tax-inclusive sizes at carrier rates,
    // paid separately; other cart lines a flat ADR freight; on-order sizes with the quote.
    {
      id: "adr",
      q: t("faqAdrQ"),
      a: f.taxInclusive ? t("faqAdrA") : f.inStock ? t("faqAdrACart", { fee: f.adrFee }) : t("faqAdrAQuote"),
    },
    f.deposit ? { id: "deposit", q: t("faqDepositQ", { deposit: f.deposit }), a: t("faqDepositA", { deposit: f.deposit }) } : null,
    { id: "vat", q: t("faqVatQ"), a: f.taxInclusive ? t("faqVatAZero", { product }) : t("faqVatA") },
    f.fgas ? { id: "fgas", q: t("faqFgasQ"), a: t("faqFgasA") } : null,
    {
      id: "dispatch",
      q: t("faqDispatchQ"),
      a: f.inStock ? t("faqDispatchAStock", transitValues()) : f.onOrder ? t("faqDispatchAOrder", { days: f.leadDays }) : t("faqDispatchA", transitValues()),
    },
    { id: "docs", q: t("faqDocsQ"), a: f.sds ? t("faqDocsA", { name: f.name }) : t("faqDocsANoSds") },
  ];
  return items.filter((i): i is PdpFaqItem => i !== null);
}

/** Price as in the ad copy: "329 €", "12,50 €" — narrow symbol, decimals only when there are cents. */
export function adPriceOptions(value: number): NumberFormatOptions {
  const whole = Number.isInteger(Math.round(value * 100) / 100);
  return { style: "currency", currency: "EUR", currencyDisplay: "narrowSymbol", minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 };
}

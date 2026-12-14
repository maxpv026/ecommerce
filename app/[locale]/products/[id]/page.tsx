import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { getProducts, type StoreProduct } from "@/lib/data";
import ProductDetail from "@/components/ProductDetail";
import { cylinderGasPrice } from "@/lib/pricing";
import { imagePathForProduct } from "@/lib/productMedia";
import { legalEntity } from "@/lib/legalEntity";
import { pdpFactsFor, pdpFaq, pdpHeading, pdpMetaDescription, pdpMetaTitle, type PdpTranslator } from "@/lib/pdpContent";

interface ProductDetailRouteProps {
  params: Promise<{ id: string; locale: string }>;
}

/**
 * ISR: each product page is rendered on its first visit, then served from
 * cache. The catalogue it reads is tagged (PRODUCTS_TAG), so any stock,
 * price or size change expires it at once (lib/catalogCache); 5 minutes is
 * only a backstop. The page never decides what can be bought: cart and
 * checkout re-read stock and prices from the database.
 */
export const revalidate = 300;

/** Empty: nothing pre-rendered at build; every product page is ISR on first request. */
export async function generateStaticParams() {
  return [];
}

/**
 * The words the page shows, computed on the server with the same builder the
 * client uses (lib/pdpContent), so <title>, the meta description and the
 * JSON-LD say exactly what the visible H1, price block and FAQ say.
 */
async function pageWords(product: StoreProduct, locale: string) {
  const t = (await getTranslations({ locale, namespace: "ProductDetail" })) as unknown as PdpTranslator;
  const tPack = (await getTranslations({ locale, namespace: "Pack" })) as unknown as PdpTranslator;
  const format = await getFormatter({ locale });
  const facts = pdpFactsFor(product, (v, o) => format.number(v, o), tPack);
  return { t, facts };
}

/** Absolute URLs for structured data / Open Graph: the canonical .com unless configured otherwise. */
const siteBase = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://www.myeenergy.com").replace(/\/+$/, "");

export async function generateMetadata({ params }: ProductDetailRouteProps): Promise<Metadata> {
  const { id, locale } = await params;
  // The cached catalogue, not a second uncached query.
  const product = (await getProducts()).find((p) => p.id === id);
  if (!product) return {};
  const { t, facts } = await pageWords(product, locale);
  // "Kältemittel R-134a 12 kg – 329 € ohne MwSt. | My Energy": the ad's
  // search term, price and tax wording, in the page's language.
  const title = pdpMetaTitle(t, facts);
  const description = pdpMetaDescription(t, facts);
  const still = imagePathForProduct(product);
  return {
    // absolute: the root layout's title template must not append a second brand.
    title: { absolute: title },
    description,
    openGraph: {
      title,
      description,
      type: "website",
      locale,
      ...(still ? { images: [{ url: `${siteBase()}${still}`, width: 768, height: 768, alt: pdpHeading(t, facts) }] } : {}),
    },
  };
}

/**
 * Product + FAQPage structured data. Mirrors the page, nothing more:
 *  • the Offer only for a size that can be bought now (on the shelf) — an
 *    on-order size's figure is a quote estimate, not an offer;
 *  • price = the figure under the H1 (329.00, net: valueAddedTaxIncluded
 *    false — the cylinder is sold without VAT; the deposit and ADR delivery
 *    are separate and named in the description);
 *  • the FAQ = the visible accordion, item for item (pdpFaq).
 */
function structuredData(product: StoreProduct, t: PdpTranslator, facts: ReturnType<typeof pdpFactsFor>, locale: string) {
  const base = siteBase();
  const url = `${base}/${locale}/products/${product.id}`;
  const still = imagePathForProduct(product);
  const name = pdpHeading(t, facts);
  const buyable = facts.inStock && facts.price !== null;
  const unitPrice = cylinderGasPrice(product.pricePerKg, product.weightKg);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Product",
        "@id": `${url}#product`,
        name,
        sku: product.sku,
        description: pdpMetaDescription(t, facts),
        url,
        ...(still ? { image: [`${base}${still}`] } : {}),
        category: product.type,
        ...(buyable
          ? {
              offers: {
                "@type": "Offer",
                url,
                price: unitPrice.toFixed(2),
                priceCurrency: "EUR",
                availability: "https://schema.org/InStock",
                itemCondition: "https://schema.org/NewCondition",
                priceSpecification: {
                  "@type": "UnitPriceSpecification",
                  price: unitPrice.toFixed(2),
                  priceCurrency: "EUR",
                  valueAddedTaxIncluded: false,
                },
                seller: { "@type": "Organization", name: legalEntity().name },
              },
            }
          : {}),
      },
      {
        "@type": "FAQPage",
        "@id": `${url}#faq`,
        mainEntity: pdpFaq(t, facts).map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: { "@type": "Answer", text: item.a },
        })),
      },
    ],
  };
}

export default async function ProductDetailRoute({ params }: ProductDetailRouteProps) {
  const { id, locale } = await params;
  // One fetch serves both the product and its rail of related items.
  const all = await getProducts();
  const product = all.find((p) => p.id === id);
  if (!product) notFound();

  // "Frequently bought together": same category first, then the rest.
  const related = [
    ...all.filter((p) => p.id !== id && p.category === product.category),
    ...all.filter((p) => p.id !== id && p.category !== product.category),
  ].slice(0, 6);

  // The size selector. Each size is its own Product row; the rows sharing
  // this one's family (its familyKey, or its refrigerant mark when none is
  // set — lib/productFamily) are its sizes, smallest first. Always includes
  // `product` itself.
  const variants = all
    .filter((p) => p.family === product.family)
    .sort((a, b) => a.weightKg - b.weightKg || a.containerType.localeCompare(b.containerType));

  const { t, facts } = await pageWords(product, locale);
  // "<" escaped so catalogue text can never close the <script> early.
  const jsonLd = JSON.stringify(structuredData(product, t, facts, locale)).replace(/</g, "\\u003c");

  return (
    <>
      <script type="application/ld+json" data-pdp-jsonld dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <ProductDetail product={product} related={related} variants={variants} />
    </>
  );
}

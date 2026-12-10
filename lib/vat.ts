import { EU_COUNTRIES, isEuCountry } from "@/lib/countries";

/**
 * Which VAT a basket carries — the seller is My Energy House LTD, Bulgaria
 * (lib/bankTransfer, lib/seller), standard rate 20%.
 *
 *   DOMESTIC       delivered in Bulgaria                              20%
 *   EU_B2B         delivered to another member state, buyer has a VAT
 *                  id of a member state other than Bulgaria that VIES
 *                  confirms (or VIES unreachable → 0% provisionally, the
 *                  order is flagged for the admin): intra-Community
 *                  supply, Art. 138 Directive 2006/112/EC — "EU B2B
 *                  reverse charge" in the shop's words                0%
 *   EU_NO_VAT_ID   another member state, no valid VAT id              20%
 *   EXPORT         delivered outside the EU (Art. 146)                0%
 *
 * Tax-inclusive lines (Product.taxInclusive) are sold WITHOUT VAT (0%) to every
 * buyer: the treatment still decides the invoice's legal wording (Art. 138 /
 * Art. 146 / "sold without VAT") and the VIES flag, never their rate (lib/cart). Not modelled: OSS
 * destination VAT on EU B2C distance sales above €10 000 a year.
 */
export const SELLER_COUNTRY = "BG";
export const DOMESTIC_VAT_RATE = 0.2;

export type VatTreatment = "DOMESTIC" | "EU_B2B" | "EU_NO_VAT_ID" | "EXPORT";
export type ViesResult = "VALID" | "INVALID" | "UNAVAILABLE";

const VAT_PREFIXES = [...EU_COUNTRIES.filter((c) => c !== "GR"), "EL"];
const VAT_FORMAT = new RegExp(`^(${VAT_PREFIXES.join("|")})[0-9A-Z+*]{2,12}$`);

/** "cz 123 456 78" → "CZ12345678"; null when it isn't an EU VAT id at all. */
export function normaliseEuVatId(value: string | null | undefined): string | null {
  const v = (value ?? "").toUpperCase().replace(/[\s.\-/]/g, "");
  return VAT_FORMAT.test(v) ? v : null;
}

/** The member state a VAT id belongs to (EL → GR). */
export const vatIdCountry = (vatId: string) => (vatId.slice(0, 2) === "EL" ? "GR" : vatId.slice(0, 2));

/**
 * The treatment for a delivery country and VAT id. `vies` is the register's
 * answer (server); omitted (the browser's preview), a well-formed foreign
 * EU id counts as valid — checkout confirms it with VIES when the order is
 * placed. An unknown country falls back to the VAT id's member state.
 */
export function vatTreatmentFor(input: { country: string | null; vatId: string | null | undefined; vies?: ViesResult | null }): { treatment: VatTreatment; rate: number; vatId: string | null } {
  const vatId = normaliseEuVatId(input.vatId);
  const country = input.country ?? (vatId ? vatIdCountry(vatId) : SELLER_COUNTRY);
  if (country === SELLER_COUNTRY) return { treatment: "DOMESTIC", rate: DOMESTIC_VAT_RATE, vatId };
  if (!isEuCountry(country)) return { treatment: "EXPORT", rate: 0, vatId };
  const foreignId = vatId && vatIdCountry(vatId) !== SELLER_COUNTRY;
  if (foreignId && input.vies !== "INVALID") return { treatment: "EU_B2B", rate: 0, vatId };
  return { treatment: "EU_NO_VAT_ID", rate: DOMESTIC_VAT_RATE, vatId };
}

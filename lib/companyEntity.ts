/**
 * The company behind the shop — the single source of truth for its identity.
 *
 * Values are from the Commercial Register extract of 10.06.2026 (UIC
 * 202561920). They are public register data, the same for every deployment,
 * so they live in the repo and are NOT read from the environment: the former
 * INVOICE_SELLER_NAME / _ADDRESS / _VAT_ID variables had drifted (the bank's
 * address instead of the registered office, a VAT ID without "BG").
 *
 * Used by the Impressum, footer, checkout, privacy page, emails, invoices,
 * quotes, safety data sheets and payment details. No secrets and no imports,
 * so client components may use it.
 *
 * Never add a personal identification number (EGN) here.
 */
export const COMPANY = {
  /** Official international name. */
  name: "My Energy House LTD.",
  /** Bulgarian legal name and its transliteration. */
  nameBg: '"Май Енерджи Хаус" ЕООД',
  nameEood: "My Energy House EOOD",
  /** Единен идентификационен код — the Commercial Register number. */
  uic: "202561920",
  vatId: "BG202561920",
  managingDirector: "Eduard Nikolaevich Starshinin",
  registerBg: "Агенция по вписванията – Търговски регистър",
} as const;

/** Registered office, by language. English is the form used on documents. */
const REGISTERED_OFFICE: Record<string, string> = {
  en: "G. S. Rakovski 18, Floor 1, Office 2, 1202 Sofia, Serdika District, Bulgaria",
  bg: "ул. „Г. С. Раковски“ № 18, ет. 1, офис 2, 1202 София, район Сердика, България",
  de: "G.-S.-Rakovski-Str. 18, 1. OG, Büro 2, 1202 Sofia, Bulgarien",
  pl: "ul. G. S. Rakovski 18, piętro 1, lokal 2, 1202 Sofia, dzielnica Serdika, Bułgaria",
  cs: "G. S. Rakovski 18, 1. patro, kancelář 2, 1202 Sofie, obvod Serdika, Bulharsko",
  uk: "вул. Г. С. Раковскі, 18, поверх 1, офіс 2, 1202 Софія, район Сердика, Болгарія",
};

export const registeredOffice = (locale = "en"): string => REGISTERED_OFFICE[locale] ?? REGISTERED_OFFICE.en;

/** Letterhead lines (invoices, quotes, SDS): the English form, one line per part. */
export const REGISTERED_OFFICE_LINES = ["G. S. Rakovski 18, Floor 1, Office 2", "1202 Sofia, Serdika District, Bulgaria"] as const;

/** "UIC / EIK: 202561920" and "VAT ID: BG202561920" — the same wording in every language. */
export const UIC_LINE = `UIC / EIK: ${COMPANY.uic}`;
export const VAT_LINE = `VAT ID: ${COMPANY.vatId}`;

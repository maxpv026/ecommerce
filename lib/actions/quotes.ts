"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { auth } from "@/auth";
import prisma from "@/lib/prisma";
import { calculateCartTotals } from "@/lib/cart";
import { vatTreatmentFor } from "@/lib/vat";
import { countryCodeOf } from "@/lib/countries";
import { cylinderGasPrice, roundMoney } from "@/lib/pricing";
import { LISTED } from "@/lib/productFamily";
import { QUOTE_LEAD_TIME_DAYS, isPurchasable, isValidEmail, normalizeEmail } from "@/lib/waitlist";
import { MAX_QUOTE_QTY, QUOTE_DELIVERY_COUNTRIES, type RequestQuoteResult } from "@/lib/quoteRequest";
import { withinActionLimit } from "@/lib/actionRateLimit";
import { alertQuoteRequest, alertShippingQuote } from "@/lib/telegram/alerts";
import { SHIPPING_QUOTE_SOURCES, isPostalCode, parseContact } from "@/lib/shippingQuote";
import { emailShippingQuote } from "@/lib/shippingQuoteEmail";
import { QUOTES_PER_HOUR, QUOTE_VALIDITY_HOURS, generateQuoteNumber } from "@/lib/quotes";
import { requiresFgasCertificate } from "@/lib/fgasSubstances";
import { getEffectiveFgasStatus } from "@/lib/fgas";

/**
 * Turns the cart into a formal quote.
 *
 * The client sends references only — SKUs and quantities, exactly what
 * checkout accepts. Every price, weight and deposit is read from the
 * database here and frozen onto the quote, and the totals are computed with
 * the same function checkout uses, so a quote accepted within 48 hours
 * charges exactly what it printed (lib/orders honours it).
 */

export type QuoteErrorCode =
  | "UNAUTHENTICATED"
  | "INVALID_INPUT"
  | "PRODUCT_NOT_FOUND"
  | "PRICE_ON_REQUEST"
  | "OUT_OF_STOCK"
  | "FGAS_UNVERIFIED"
  | "RATE_LIMITED"
  | "FAILED";

export type CreateQuoteResult =
  | { ok: true; id: string; quoteNumber: string; validUntil: string; totalAmount: number }
  | { ok: false; code: QuoteErrorCode; skus?: string[] };

const CartItems = z
  .array(z.object({ sku: z.string().trim().min(1).max(64), qty: z.number().int().min(1).max(99) }))
  .min(1)
  .max(50);

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === "P2002";

export async function createQuote(cartItems: unknown): Promise<CreateQuoteResult> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, code: "UNAUTHENTICATED" };

  const parsed = CartItems.safeParse(cartItems);
  if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };

  // One line per SKU — a cart that somehow holds the same SKU twice is quoted as one line.
  const qtyBySku = new Map<string, number>();
  for (const { sku, qty } of parsed.data) qtyBySku.set(sku, Math.min(99, (qtyBySku.get(sku) ?? 0) + qty));

  const [buyer, recent, products] = await Promise.all([
    // The row, not the session: a stale token can't quote gas after a revocation.
    prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, email: true, companyName: true, vatNumber: true, fGasStatus: true, fGasExpiresAt: true, addresses: { where: { isDefault: true }, select: { country: true }, take: 1 } },
    }),
    prisma.quote.count({ where: { userId, createdAt: { gt: new Date(Date.now() - 60 * 60 * 1000) } } }),
    prisma.product.findMany({ where: { ...LISTED, sku: { in: [...qtyBySku.keys()] } } }),
  ]);
  if (!buyer) return { ok: false, code: "UNAUTHENTICATED" };
  if (recent >= QUOTES_PER_HOUR) return { ok: false, code: "RATE_LIMITED" };

  const bySku = new Map(products.map((p) => [p.sku, p]));
  const missing = [...qtyBySku.keys()].filter((sku) => !bySku.has(sku));
  if (missing.length) return { ok: false, code: "PRODUCT_NOT_FOUND", skus: missing };

  const lines = [...qtyBySku].map(([sku, qty]) => ({ product: bySku.get(sku)!, qty }));

  // Regulatory gate, the same rule as checkout (lib/fgasSubstances + the
  // effective status): fluorinated gas only for a certificate in force. A
  // buyer without one can still quote tools, accessories and hydrocarbons.
  const gas = lines.filter((l) => requiresFgasCertificate(l.product)).map((l) => l.product.sku);
  if (gas.length && getEffectiveFgasStatus(buyer) !== "VERIFIED") return { ok: false, code: "FGAS_UNVERIFIED", skus: gas };

  // A quote must be something checkout could accept: a price to hold, and
  // the stock to fill it today. Stock is not reserved — it's re-checked when
  // the quote is ordered. What isn't on the shelf is quoted by a manager
  // instead (requestQuote below).
  const unpriced = lines.filter((l) => !(l.product.pricePerKg > 0)).map((l) => l.product.sku);
  if (unpriced.length) return { ok: false, code: "PRICE_ON_REQUEST", skus: unpriced };
  const short = lines.filter((l) => !isPurchasable(l.product) || l.product.stockQuantity < l.qty).map((l) => l.product.sku);
  if (short.length) return { ok: false, code: "OUT_OF_STOCK", skus: short };

  // VAT as the buyer's checkout would charge it (lib/vat) — from their VAT id
  // and default address; the order re-decides it (with VIES) when placed.
  const vat = vatTreatmentFor({ country: countryCodeOf(buyer.addresses[0]?.country), vatId: buyer.vatNumber });
  const totals = calculateCartTotals(
    lines.map((l) => ({
      pricePerKg: l.product.pricePerKg,
      weightKg: l.product.weightKg,
      qty: l.qty,
      deposit: Number(l.product.cylinderDeposit),
      taxInclusive: l.product.taxInclusive,
    })),
    { vatRate: vat.rate }
  );

  const now = new Date();
  const validUntil = new Date(now.getTime() + QUOTE_VALIDITY_HOURS * 60 * 60 * 1000);

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const quote = await prisma.quote.create({
        data: {
          quoteNumber: generateQuoteNumber(now),
          userId,
          validUntil,
          buyerName: buyer.name,
          buyerEmail: buyer.email,
          companyName: buyer.companyName,
          vatNumber: buyer.vatNumber,
          subtotal: roundMoney(totals.subtotal),
          depositTotal: roundMoney(totals.deposit),
          shippingAmount: roundMoney(totals.shipping),
          vatAmount: roundMoney(totals.vat),
          totalAmount: roundMoney(totals.total),
          items: {
            create: lines.map(({ product, qty }) => {
              const unitPrice = cylinderGasPrice(product.pricePerKg, product.weightKg);
              return {
                productId: product.id,
                sku: product.sku,
                name: product.name,
                variant: product.weight,
                quantity: qty,
                pricePerKg: product.pricePerKg,
                weightKg: product.weightKg,
                unitPrice,
                deposit: product.cylinderDeposit,
                lineTotal: roundMoney(unitPrice * qty),
              };
            }),
          },
        },
        select: { id: true, quoteNumber: true, totalAmount: true },
      });

      revalidatePath("/[locale]/profile/quotes", "page");
      return {
        ok: true,
        id: quote.id,
        quoteNumber: quote.quoteNumber,
        validUntil: validUntil.toISOString(),
        totalAmount: Number(quote.totalAmount),
      };
    } catch (error) {
      if (isUniqueViolation(error) && attempt < 4) continue;
      console.error("[quotes] createQuote failed:", error);
      return { ok: false, code: "FAILED" };
    }
  }
  return { ok: false, code: "FAILED" };
}

// ─── Quote requests: "Available on order · 14+ days" ───

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

const QuoteRequestInput = z.object({
  productId: z.string().trim().min(1).max(64),
  quantity: z.number().int().min(1).max(MAX_QUOTE_QTY),
  companyName: z.string().trim().min(2).max(160),
  email: z.string().trim().max(254).refine(isValidEmail),
  // Digits with the usual separators; at least 6 digits so it can be dialled.
  phone: z
    .string()
    .trim()
    .max(32)
    .regex(/^\+?[\d\s().\-/]+$/)
    .refine((v) => v.replace(/\D/g, "").length >= 6),
  country: z.enum(QUOTE_DELIVERY_COUNTRIES),
  vatNumber: optionalText(20).refine((v) => v === null || /^[A-Za-z]{2}[A-Za-z0-9 .\-]{2,18}$/.test(v)),
  comment: optionalText(1000),
  locale: z.string().trim().max(8).optional(),
  /** Honeypot: a hidden field people never see. Anything in it is a bot. */
  website: z.string().max(200).optional(),
});

/** Per address, per 10 minutes — a buyer asking about a few gases is fine, a script isn't. */
const QUOTE_REQUEST_RULE = { limit: 6, windowMs: 10 * 60_000 };
/** Per e-mail address, per rolling hour. */
const QUOTE_REQUESTS_PER_EMAIL_HOUR = 10;

/**
 * A B2B inquiry for a product that isn't on the shelf. Open to guests: the
 * contact block is the point of it. Nothing here is a price promise — the
 * row records the estimate the buyer saw, and a manager confirms the final
 * B2B price and the delivery date (lead time QUOTE_LEAD_TIME_DAYS+ days).
 *
 * Saves the request, then alerts the team in Telegram ("[QUOTE · 14+ DAYS]")
 * after the response, so a slow Telegram never holds the buyer up.
 */
export async function requestQuote(input: unknown): Promise<RequestQuoteResult> {
  const parsed = QuoteRequestInput.safeParse(input);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? "")))].filter(Boolean);
    return { ok: false, code: "INVALID_INPUT", fields };
  }
  const data = parsed.data;
  // A bot filled the honeypot: answer like a success, store nothing.
  if (data.website) return { ok: true, reference: "RFQ-RECEIVED" };

  if (!(await withinActionLimit("quote-request", QUOTE_REQUEST_RULE))) return { ok: false, code: "RATE_LIMITED" };

  const email = normalizeEmail(data.email);
  const [session, product, recent] = await Promise.all([
    auth(),
    prisma.product.findFirst({
      where: { ...LISTED, id: data.productId },
      select: { id: true, sku: true, name: true, weight: true, pricePerKg: true, weightKg: true, priceEstimated: true, leadTimeDays: true },
    }),
    prisma.quoteRequest.count({ where: { email, createdAt: { gt: new Date(Date.now() - 60 * 60 * 1000) } } }),
  ]);
  if (!product) return { ok: false, code: "PRODUCT_NOT_FOUND" };
  if (recent >= QUOTE_REQUESTS_PER_EMAIL_HOUR) return { ok: false, code: "RATE_LIMITED" };

  const priced = product.pricePerKg > 0;
  const estimatedTotal = priced ? roundMoney(cylinderGasPrice(product.pricePerKg, product.weightKg) * data.quantity) : null;
  const now = new Date();

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const row = await prisma.quoteRequest.create({
        data: {
          reference: generateQuoteNumber(now, "RFQ"),
          userId: session?.user?.id ?? null,
          productId: product.id,
          sku: product.sku,
          productName: product.name,
          variant: product.weight,
          quantity: data.quantity,
          pricePerKg: product.pricePerKg,
          weightKg: product.weightKg,
          priceEstimated: priced && product.priceEstimated,
          estimatedTotal,
          leadTimeDays: product.leadTimeDays ?? QUOTE_LEAD_TIME_DAYS,
          companyName: data.companyName,
          email,
          phone: data.phone,
          country: data.country,
          vatNumber: data.vatNumber?.toUpperCase().replace(/[\s.\-]/g, "") ?? null,
          comment: data.comment,
          locale: data.locale ?? null,
        },
        select: { id: true, reference: true },
      });
      after(() => alertQuoteRequest(row.id).then(() => undefined));
      return { ok: true, reference: row.reference };
    } catch (error) {
      if (isUniqueViolation(error) && attempt < 4) continue;
      console.error("[quotes] requestQuote failed:", error);
      return { ok: false, code: "FAILED" };
    }
  }
  return { ok: false, code: "FAILED" };
}

// ─── "Get exact ADR shipping quote": country + postal code, quantity, contact ───

const ShippingQuoteInput = z.object({
  items: z
    .array(z.object({ sku: z.string().trim().min(1).max(64), qty: z.number().int().min(1).max(MAX_QUOTE_QTY) }))
    .min(1)
    .max(20),
  country: z.enum(QUOTE_DELIVERY_COUNTRIES),
  postalCode: z.string().trim().refine(isPostalCode),
  contact: z.string().refine((v) => parseContact(v) !== null),
  source: z.enum(SHIPPING_QUOTE_SOURCES),
  locale: z.string().trim().max(8).optional(),
  /** Honeypot, as in QuoteRequestInput. */
  website: z.string().max(200).optional(),
});

/**
 * A buyer asks what ADR shipping to their address costs, before ordering.
 * No price is calculated or promised: the row and the alerts (Telegram and
 * the owner's inbox) let the team answer with the carrier's figure.
 *
 * Stored as a QuoteRequest without a schema change: the first line is the
 * row's product, and the postal code, the source and every line go into
 * `comment`; the contact fills email or phone, the other stays empty.
 */
export async function requestShippingQuote(input: unknown): Promise<RequestQuoteResult> {
  const parsed = ShippingQuoteInput.safeParse(input);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? "")))].filter(Boolean);
    return { ok: false, code: "INVALID_INPUT", fields };
  }
  const data = parsed.data;
  if (data.website) return { ok: true, reference: "RFQ-RECEIVED" };

  if (!(await withinActionLimit("quote-request", QUOTE_REQUEST_RULE))) return { ok: false, code: "RATE_LIMITED" };

  const { email, phone } = parseContact(data.contact)!;
  const qtyBySku = new Map<string, number>();
  for (const { sku, qty } of data.items) qtyBySku.set(sku, Math.min(MAX_QUOTE_QTY, (qtyBySku.get(sku) ?? 0) + qty));
  const [session, products, recent] = await Promise.all([
    auth(),
    prisma.product.findMany({
      where: { ...LISTED, sku: { in: [...qtyBySku.keys()] } },
      select: { id: true, sku: true, name: true, weight: true, pricePerKg: true, weightKg: true, priceEstimated: true, leadTimeDays: true },
    }),
    prisma.quoteRequest.count({ where: { ...(email ? { email } : { phone }), createdAt: { gt: new Date(Date.now() - 60 * 60 * 1000) } } }),
  ]);
  // In the buyer's order; a size no longer sold is left out.
  const lines = [...qtyBySku].flatMap(([sku, qty]) => {
    const product = products.find((p) => p.sku === sku);
    return product ? [{ product, qty }] : [];
  });
  const first = lines[0];
  if (!first) return { ok: false, code: "PRODUCT_NOT_FOUND" };
  if (recent >= QUOTE_REQUESTS_PER_EMAIL_HOUR) return { ok: false, code: "RATE_LIMITED" };

  const postalCode = data.postalCode.toUpperCase();
  const goods = lines.map((l) => ({ sku: l.product.sku, name: l.product.name, variant: l.product.weight, qty: l.qty }));
  const priced = lines.every((l) => l.product.pricePerKg > 0);
  const now = new Date();

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const row = await prisma.quoteRequest.create({
        data: {
          reference: generateQuoteNumber(now, "RFQ"),
          userId: session?.user?.id ?? null,
          productId: first.product.id,
          sku: first.product.sku,
          productName: first.product.name,
          variant: first.product.weight,
          quantity: first.qty,
          pricePerKg: first.product.pricePerKg,
          weightKg: first.product.weightKg,
          priceEstimated: first.product.pricePerKg > 0 && first.product.priceEstimated,
          estimatedTotal: priced ? roundMoney(lines.reduce((sum, l) => sum + cylinderGasPrice(l.product.pricePerKg, l.product.weightKg) * l.qty, 0)) : null,
          leadTimeDays: first.product.leadTimeDays ?? QUOTE_LEAD_TIME_DAYS,
          companyName: "—",
          email,
          phone,
          country: data.country,
          comment: `[ADR SHIPPING QUOTE] postal code ${postalCode} · from ${data.source} · ${goods.map((g) => `${g.qty}× ${g.name} ${g.variant} (${g.sku})`).join("; ")}`.slice(0, 1000),
          locale: data.locale ?? null,
        },
        select: { reference: true },
      });
      const lead = { reference: row.reference, goods, country: data.country, postalCode, email, phone, locale: data.locale ?? null, source: data.source, registered: Boolean(session?.user?.id) };
      after(() => Promise.allSettled([alertShippingQuote(lead), emailShippingQuote(lead)]).then(() => undefined));
      return { ok: true, reference: row.reference };
    } catch (error) {
      if (isUniqueViolation(error) && attempt < 4) continue;
      console.error("[quotes] requestShippingQuote failed:", error);
      return { ok: false, code: "FAILED" };
    }
  }
  return { ok: false, code: "FAILED" };
}

/** The signed-in buyer's own contact block, to pre-fill the quote modal. Null for a guest. */
export async function quoteRequestPrefill(): Promise<{ companyName: string; email: string; phone: string; vatNumber: string; country: string } | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { companyName: true, email: true, phone: true, vatNumber: true, countryCode: true } });
  if (!u) return null;
  const country = (QUOTE_DELIVERY_COUNTRIES as readonly string[]).includes(u.countryCode ?? "") ? u.countryCode! : "";
  return { companyName: u.companyName ?? "", email: u.email ?? "", phone: u.phone ?? "", vatNumber: u.vatNumber ?? "", country };
}

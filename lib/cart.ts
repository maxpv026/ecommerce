import { cylinderGasPrice } from "./pricing";

/**
 * ADR (dangerous-goods) freight, charged on every order with goods in it.
 * There is no free-freight threshold: the €600 one was withdrawn, and with it
 * every "free freight" badge and progress bar. Orders placed while it applied
 * keep their frozen totals (lib/orderTotals recovers their shipping as 0).
 */
export const ADR_SHIPPING_EUR = 48;
// EU VAT applied at checkout preview. placeOrder() applies the same rate
// server-side — keep the two in sync via this shared constant.
export const VAT_RATE = 0.2;
// The cylinder deposit is a refundable amount, not part of the goods
// supply, so it stays outside the VAT base. Flip this if your tax regime
// treats returnable-packaging deposits as taxable.
const CYLINDER_DEPOSIT_VATABLE = false;

/**
 * What the totals need to know about one cart line. Gas is priced by
 * weight: one cylinder costs pricePerKg × weightKg; the deposit is charged
 * per cylinder on top and never folded into the gas figure.
 *
 * A TAX-INCLUSIVE line (Product.taxInclusive — the column keeps its name) is
 * the exception: its price is FINAL and sold WITHOUT VAT (0%) to every buyer,
 * whatever their country or VAT id — VAT is never added on top and never
 * carved out of it. The refundable cylinder deposit is charged as usual. ADR
 * delivery is NOT included and NOT free: for a basket of such lines only it
 * is paid separately at carrier rates, so it is not a line of this total
 * (shipping 0, deliverySeparate).
 */
export interface CartPricingLine {
  pricePerKg: number;
  weightKg: number;
  qty: number;
  /** Per-cylinder deposit (Product.cylinderDeposit); 0 / omitted for equipment. */
  deposit?: number;
  /** Product.taxInclusive — see above. */
  taxInclusive?: boolean;
}

export interface TotalsOptions {
  /**
   * The VAT rate the buyer's treatment sets for STANDARD lines (lib/vat): 0.2
   * domestic / EU buyer without a valid VAT id, 0 for an intra-Community B2B
   * supply or export. Tax-inclusive lines are 0% whatever it is. Omitted:
   * VAT_RATE. The cart shows the EU B2B default, 0.
   */
  vatRate?: number;
  /** A placed order's frozen freight (Order.shippingAmount), instead of today's rule. */
  shipping?: number;
}

export interface CartTotals {
  count: number;
  /** Goods, NET of VAT (a tax-inclusive line's price is already net: 0% VAT). Never includes the deposit. */
  subtotal: number;
  /** Number of cylinders a deposit is charged on. */
  depositUnits: number;
  /** Mandatory, refundable cylinder deposit — Σ deposit × qty, its own line. */
  deposit: number;
  /** ADR freight, net. 0 for a tax-inclusive basket (deliverySeparate). */
  shipping: number;
  /**
   * Delivery is arranged and billed separately, outside this total — a
   * basket of tax-inclusive lines only. Never "free" or "included": say so.
   */
  deliverySeparate: boolean;
  vat: number;
  total: number;
  /** The rate the VAT line is at (0–1): 0 for a basket of tax-inclusive lines only. */
  vatRate: number;
  /** Every line tax-inclusive: final prices, 0% VAT, ADR paid separately. */
  taxInclusive: boolean;
  /** At least one line is tax-inclusive. */
  hasTaxInclusive: boolean;
}

/** Cent rounding, EPSILON-guarded (1.005 → 1.01) — the same as the invoice's. */
export function cents(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function lineUnitPrice(line: Pick<CartPricingLine, "pricePerKg" | "weightKg">): number {
  return cylinderGasPrice(line.pricePerKg, line.weightKg);
}

/**
 * Builds the pricing line for a persisted cart entry, preferring the live
 * catalog product when it's known so a stale cart can never understate the
 * price, weight or deposit. Falls back to the values captured at add time.
 */
export function pricingLineFor(
  line: { pricePerKg: number; weightKg: number; deposit: number; qty: number },
  product?: { pricePerKg: number; weightKg: number; cylinderDeposit: number; taxInclusive?: boolean } | null
): CartPricingLine {
  return {
    pricePerKg: product?.pricePerKg ?? line.pricePerKg,
    weightKg: product?.weightKg ?? line.weightKg,
    deposit: product?.cylinderDeposit ?? line.deposit,
    qty: line.qty,
    taxInclusive: Boolean(product?.taxInclusive),
  };
}

/**
 * The one totals function — cart, checkout, the server's order and the
 * stored order's breakdown (lib/orderTotals) all run it, so the figure a
 * buyer saw is the figure invoiced.
 *
 *   standard lines        net price × qty; + deposit; VAT = rate × net, on top
 *   tax-inclusive lines   price × qty, final and VAT-free (0%) for every
 *                         buyer; + deposit (1 × 329 + 15 = 344,00)
 *   ADR freight           once per order with standard goods, net, VAT on
 *                         top at the order's rate. A basket of tax-inclusive
 *                         lines only carries none: its delivery is paid
 *                         separately at carrier rates (deliverySeparate)
 */
export function calculateCartTotals(items: CartPricingLine[], options: TotalsOptions = {}): CartTotals {
  const inclusive = items.filter((i) => i.taxInclusive);
  const standard = items.filter((i) => !i.taxInclusive);
  const taxInclusive = items.length > 0 && standard.length === 0;
  // Only standard goods are taxed; a basket of VAT-free lines is 0% outright.
  const rate = taxInclusive ? 0 : (options.vatRate ?? VAT_RATE);
  const count = items.reduce((n, i) => n + i.qty, 0);

  const inclusiveSubtotal = cents(inclusive.reduce((n, i) => n + lineUnitPrice(i) * i.qty, 0));
  const standardSubtotal = cents(standard.reduce((n, i) => n + lineUnitPrice(i) * i.qty, 0));
  const depositUnits = items.reduce((n, i) => n + ((i.deposit ?? 0) > 0 ? i.qty : 0), 0);
  const deposit = cents(items.reduce((n, i) => n + (i.deposit ?? 0) * i.qty, 0));
  const standardDeposit = cents(standard.reduce((n, i) => n + (i.deposit ?? 0) * i.qty, 0));
  const shipping = options.shipping ?? (standardSubtotal > 0 ? ADR_SHIPPING_EUR : 0);
  const vat = cents((standardSubtotal + shipping + (CYLINDER_DEPOSIT_VATABLE ? standardDeposit : 0)) * rate);

  const subtotal = cents(inclusiveSubtotal + standardSubtotal);
  const total = cents(subtotal + deposit + shipping + vat);

  return { count, subtotal, depositUnits, deposit, shipping, deliverySeparate: taxInclusive && shipping === 0, vat, total, vatRate: rate, taxInclusive, hasTaxInclusive: inclusive.length > 0 };
}

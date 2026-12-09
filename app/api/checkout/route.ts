import { z } from "zod";
import { auth } from "@/auth";
import prisma from "@/lib/prisma";
import { BANK_TRANSFER_METHOD } from "@/lib/payment";
import { commitOrder, prepareOrder, type OrderErrorCode } from "@/lib/orders";
import { alertNewOrder } from "@/lib/telegram/alerts";
import { issueInvoiceForOrder } from "@/lib/invoicing";
import { convertRestockAlerts } from "@/lib/smartRestock";
import { clearSavedCart } from "@/lib/savedCart";
import { generateInvoicePdfBuffer } from "@/lib/pdf";
import { sendOrderConfirmation, sendOrderFgasPendingEmail } from "@/lib/orderEmails";
import { GuestDetails, resolveGuestBuyer } from "@/lib/guestCheckout";
import { attachOrderDocument, cleanCertificateNumber, linkUrl, newLinkToken, readOrderFgasFile, type OrderFgasFile } from "@/lib/orderFgas";
import { alertOrderFgas } from "@/lib/telegram/orderFgas";
import { resolveNewUserLocale } from "@/lib/userLocale";
import { withinActionLimit } from "@/lib/actionRateLimit";
import { countryCodeOf, isEuCountry } from "@/lib/countries";
import { normaliseEuVatId, vatIdCountry, vatTreatmentFor, SELLER_COUNTRY, type ViesResult } from "@/lib/vat";
import { checkVies } from "@/lib/vies";

/**
 * Places a B2B order for payment by bank transfer.
 *
 *   POST /api/checkout
 *   { "addressId": "...", "items": [{ "sku": "R32", "qty": 2 }] }
 *   — or multipart/form-data: `payload` (that JSON) + `fgasDocument` (a file)
 *
 *   Signed in: addressId. Guest (no session): `guest` — contact + delivery
 *   address (lib/guestCheckout). F-Gas basket: `fgas` — the EU 2024/573
 *   declaration, and how certification is proven: "UPLOAD" (the file) or
 *   "WHATSAPP" (sent to the manager before dispatch). Without a certificate
 *   in force on a signed-in account (always, for a guest) the order is
 *   RESERVED: PENDING_VERIFICATION, no invoice until an admin approves
 *   (lib/orderFgas), and no dispatch before (lib/shipping/update).
 *
 *   200 { ok: true, orderId, orderNumber, totalAmount, fgasPending, accessToken? }
 *   4xx { ok: false, code }   — see OrderErrorCode + the checkout codes below
 *
 * There is no payment provider in this flow: the order is recorded as
 * PENDING / awaiting payment, the buyer is shown the company's bank details,
 * and an admin marks it paid when the transfer lands.
 *
 * Order of operations, and why:
 *
 *   1. Validate everything first — identity, the F-Gas certificate, address
 *      ownership, the products, their stock. Nothing is written for a basket
 *      that could never legally ship.
 *   2. Price the basket from the database, never from the request body.
 *   3. Reserve the stock and write the order in one transaction.
 *   4. Tell the admin. This is deliberately last and deliberately non-fatal:
 *      the order already exists, so a Telegram outage must not turn a placed
 *      order into an error the buyer sees.
 */

// The Telegram call is the only slow part, and it is capped at 8s.
export const maxDuration = 20;

const CheckoutRequest = z.object({
  addressId: z.string().min(1).optional(),
  guest: GuestDetails.optional(),
  fgas: z
    .object({
      method: z.enum(["UPLOAD", "WHATSAPP"]),
      certificateNumber: z.string().max(120).optional(),
      // The EU 2024/573 declaration checkbox: must be literally true.
      declaration: z.literal(true),
    })
    .optional(),
  // The page's language: a new guest row is saved in it (lib/userLocale).
  locale: z.string().max(8).optional(),
  // Honeypot: a real buyer never fills it.
  website: z.string().max(200).optional(),
  items: z.array(z.object({ sku: z.string().min(1), qty: z.number().int().min(1).max(99) })).min(1).max(50),
  quoteId: z.string().min(1).max(64).optional(),
  // Delivery / PO note (ramp, call-ahead, gate code, internal PO). One line.
  note: z.string().trim().max(280).optional(),
});

type CheckoutErrorCode =
  | OrderErrorCode
  /** A guest used an email that has a real account: sign in instead. */
  | "ACCOUNT_EXISTS"
  /** F-Gas basket without the EU 2024/573 declaration ticked. */
  | "FGAS_DECLARATION_REQUIRED"
  /** "Upload" chosen for a reserved F-Gas order, but no file came. */
  | "FGAS_DOCUMENT_REQUIRED"
  | "FGAS_FILE_UNSUPPORTED"
  | "FGAS_FILE_TOO_LARGE"
  | "FGAS_FILE_CORRUPT"
  | "RATE_LIMITED";

const STATUS: Record<CheckoutErrorCode, number> = {
  ACCOUNT_EXISTS: 409,
  FGAS_DECLARATION_REQUIRED: 400,
  FGAS_DOCUMENT_REQUIRED: 400,
  FGAS_FILE_UNSUPPORTED: 415,
  FGAS_FILE_TOO_LARGE: 413,
  FGAS_FILE_CORRUPT: 400,
  RATE_LIMITED: 429,
  UNAUTHENTICATED: 401,
  FGAS_UNVERIFIED: 403,
  FGAS_EXPIRED: 403,
  INVALID_INPUT: 400,
  ADDRESS_NOT_FOUND: 404,
  PRODUCT_NOT_FOUND: 404,
  OUT_OF_STOCK: 409,
  PRICE_ON_REQUEST: 409,
  QUOTE_INVALID: 409,
  ORDER_FAILED: 500,
};

const fail = (code: CheckoutErrorCode) => Response.json({ ok: false, code }, { status: STATUS[code] });
const FILE_ERROR = { UNSUPPORTED_TYPE: "FGAS_FILE_UNSUPPORTED", TOO_LARGE: "FGAS_FILE_TOO_LARGE", CORRUPT_FILE: "FGAS_FILE_CORRUPT" } as const;

export async function POST(request: Request) {
  const session = await auth();
  const sessionUserId = session?.user?.id ?? null;

  // JSON, or multipart when an F-Gas document comes with it.
  let raw: unknown;
  let upload: File | null = null;
  try {
    if ((request.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const form = await request.formData();
      raw = JSON.parse(String(form.get("payload") ?? ""));
      const file = form.get("fgasDocument");
      upload = file instanceof File && file.size > 0 ? file : null;
    } else {
      raw = await request.json();
    }
  } catch {
    return fail("INVALID_INPUT");
  }

  const parsed = CheckoutRequest.safeParse(raw);
  if (!parsed.success) return fail("INVALID_INPUT");
  const input = parsed.data;
  const isGuest = !sessionUserId;
  if (isGuest && (!input.guest || input.quoteId)) return fail(input.guest ? "INVALID_INPUT" : "UNAUTHENTICATED");
  if (!isGuest && !input.addressId) return fail("INVALID_INPUT");
  // No session to throttle on: per address, a handful of orders is plenty.
  if (isGuest && !(await withinActionLimit("guest-checkout", { limit: 6, windowMs: 10 * 60_000 }))) return fail("RATE_LIMITED");
  // A bot that filled the honeypot gets a plausible failure and no order.
  if (input.website) return fail("ORDER_FAILED");

  let document: OrderFgasFile | null = null;
  if (upload) {
    const read = await readOrderFgasFile(upload);
    if (!read.ok) return fail(FILE_ERROR[read.code]);
    document = read.file;
  }

  // ── Who is buying: the session's account, or a guest row (lib/guestCheckout) ──
  let userId = sessionUserId;
  let addressId = input.addressId ?? null;
  let guestCleanup: (() => Promise<void>) | null = null;
  if (isGuest) {
    const locale = await resolveNewUserLocale(input.locale);
    const before = await prisma.user.findFirst({ where: { email: { equals: input.guest!.email, mode: "insensitive" } }, select: { id: true } });
    const buyer = await resolveGuestBuyer(input.guest!, locale);
    if (!buyer.ok) return fail(buyer.code);
    userId = buyer.userId;
    addressId = buyer.addressId;
    // A basket refused below must not leave a stray address (or a brand-new, orderless row) behind.
    guestCleanup = async () => {
      await prisma.address.delete({ where: { id: buyer.addressId } }).catch(() => undefined);
      if (!before) await prisma.user.deleteMany({ where: { id: buyer.userId, orders: { none: {} } } }).catch(() => undefined);
    };
  }

  // ── VAT (lib/vat): delivery country + the buyer's VAT id; VIES for a foreign EU id ──
  const buyerRow = await prisma.user.findUnique({ where: { id: userId! }, select: { vatNumber: true } });
  const addressRow = addressId ? await prisma.address.findFirst({ where: { id: addressId, userId: userId! }, select: { country: true } }) : null;
  const country = countryCodeOf(addressRow?.country);
  const vatId = normaliseEuVatId(isGuest ? input.guest!.vatNumber : buyerRow?.vatNumber);
  // VIES only when it decides something: a foreign EU id on a delivery inside the EU but not to Bulgaria.
  const needsVies = Boolean(vatId) && vatIdCountry(vatId!) !== SELLER_COUNTRY && country !== SELLER_COUNTRY && (country === null || isEuCountry(country));
  const vies: ViesResult | null = needsVies ? await checkVies(vatId!) : null;
  const vat = vatTreatmentFor({ country, vatId, vies });

  // ── 1 & 2. Every gate, and the authoritative totals ──
  const prepared = await prepareOrder(
    userId,
    { addressId, items: input.items, ...(input.quoteId ? { quoteId: input.quoteId } : {}) },
    // A guest never borrows an account's certificate; anyone without one in
    // force may reserve and prove it for this order.
    { useAccountCertificate: !isGuest, allowPendingFgas: true, vatRate: vat.rate }
  );
  const refuse = async (code: CheckoutErrorCode) => {
    await guestCleanup?.();
    return fail(code);
  };
  if (!prepared.ok) return refuse(prepared.code);
  const draft = prepared.value;
  const pendingFgas = draft.fgasVerification === "PENDING";
  if (draft.fgasVerification && !input.fgas?.declaration) return refuse("FGAS_DECLARATION_REQUIRED");
  if (pendingFgas && input.fgas?.method === "UPLOAD" && !document) return refuse("FGAS_DOCUMENT_REQUIRED");
  // The secret link: a guest's way back to the order (confirmation, status,
  // re-upload); for a reserved F-Gas order, the re-upload link either way.
  const accessToken = isGuest || pendingFgas ? newLinkToken() : null;

  // ── 3. Reserve the stock and record the order ──
  const committed = await commitOrder(
    draft,
    {
      paymentMethod: BANK_TRANSFER_METHOD,
      totalAmount: draft.totals.total,
      customerNote: input.note ?? null,
    },
    {
      method: pendingFgas ? (document ? "UPLOAD" : "WHATSAPP") : null,
      certificateNumber: cleanCertificateNumber(input.fgas?.certificateNumber),
      declarationAt: input.fgas?.declaration ? new Date() : null,
      uploadToken: accessToken,
    },
    { treatment: vat.treatment, country, vatId: vat.vatId, check: vies }
  );
  if (!committed.ok) return refuse(committed.code);
  const order = committed.value;

  // ── 3b. The F-Gas proof: the document into the private archive, then to the admins ──
  if (pendingFgas) {
    if (document) {
      try {
        await attachOrderDocument(order.id, document, cleanCertificateNumber(input.fgas?.certificateNumber));
      } catch (error) {
        // The order stands (reserved); the buyer can upload again from their link.
        console.error(`[order-fgas] could not store the document for ${order.orderNumber}:`, error);
        document = null;
      }
    }
    // The file itself (or the order details, for "I'll send it on WhatsApp") with ✅ / ❌ buttons.
    await alertOrderFgas(order.id, document ? { bytes: document.bytes, contentType: document.contentType, name: document.name } : null);
  }

  // ── 4. Tell the admin where the cylinders are going ──
  //
  // Awaited, not fire-and-forget: a promise still in flight when the response
  // is returned can simply be discarded on a serverless runtime, which would
  // silently drop notifications. `notifyAdmin` never rejects and is capped at
  // 8s, so the worst case is a slower response — never a failed order.
  const buyer = await prisma.user
    .findUnique({ where: { id: draft.userId }, select: { name: true, email: true, companyName: true } })
    .catch(() => null);

  // Interactive alert (lib/telegram/alerts): linked admins + allowlisted chats, with
  // "confirm payment / ship / cancel" buttons. Never throws; a no-op without a bot token.
  await alertNewOrder(order.id);

  // ── 5. Credit any restock suggestion this order acted on ──
  //
  // A completed sale, not a click: the card deliberately leaves the alert
  // open when the item is added to the basket, because a basket is abandoned
  // often enough that converting there would flatter the metric. Only
  // NOTIFIED rows are promoted — a PENDING one was never actually sent, and
  // crediting a message nobody received would overstate how well this works.
  //
  // Caught separately: a conversion is a statistic. Losing one must never
  // turn a placed order into a failed response.
  try {
    const converted = await convertRestockAlerts(
      draft.userId,
      draft.lines.map(({ product }) => product.id)
    );
    if (converted > 0) {
      console.info(`[SMART-RESTOCK] ${order.orderNumber} converted ${converted} alert(s).`);
    }
  } catch (error) {
    console.error(`[SMART-RESTOCK] could not credit alerts for ${order.orderNumber}:`, error);
  }

  // The basket became an order: drop its server copy so no "you left items
  // in your cart" reminder follows a purchase. The browser clears its cart
  // too and syncs the empty basket, but that request can be lost when the
  // tab closes; this one can't. Caught: a stale snapshot is not worth a
  // failed response (the reminder also skips anyone who ordered since).
  try {
    await clearSavedCart(draft.userId);
  } catch (error) {
    console.error(`[cart-sync] could not clear the saved cart after ${order.orderNumber}:`, error);
  }

  // ── 6. Bill it, open the cylinder ledger, and send the invoice ──
  //
  // Not for a reserved F-Gas order: nobody is invoiced (or asked to pay) for
  // gas they may not be allowed to buy. lib/orderFgas issues the invoice when
  // an admin approves; until then the buyer gets the "reserved" email with
  // their upload / status link.
  if (pendingFgas && accessToken) {
    await sendOrderFgasPendingEmail(order.id, linkUrl(accessToken, input.locale ?? null));
    // The link token only for a guest: a signed-in buyer reaches the order with their session (no secret in their history).
    return Response.json({ ok: true, orderId: order.id, orderNumber: order.orderNumber, totalAmount: order.totalAmount, invoiceNumber: null, cylindersBorrowed: 0, fgasPending: true, ...(isGuest ? { accessToken } : {}) });
  }
  //
  // Everything from here is POST-SALE. The order is committed and the stock
  // is reserved; if any of this fails the customer still has a valid order,
  // so each step is caught separately and the response never depends on them.
  // issueInvoiceForOrder is idempotent, so a support tool can re-run it.
  let invoiceNumber: string | null = null;
  let cylindersBorrowed = 0;

  try {
    const issued = await issueInvoiceForOrder(order.id);
    invoiceNumber = issued.invoiceNumber;
    cylindersBorrowed = issued.cylindersBorrowed;
  } catch (error) {
    console.error(`[INVOICE] could not issue an invoice for ${order.orderNumber}:`, error);
  }

  if (invoiceNumber && buyer?.email) {
    // Rendering is the part most likely to break (fonts, a odd glyph, a big
    // order), and it must not take the email down with it — the confirmation
    // still goes, just without the attachment.
    let pdf: Buffer | null = null;
    try {
      pdf = await generateInvoicePdfBuffer(order.id);
    } catch (error) {
      console.error(`[INVOICE] PDF render failed for ${invoiceNumber}:`, error);
    }

    // Built from the stored order (lib/orderEmails), so its receipt matches
    // the attached invoice line for line. Never throws.
    const delivery = await sendOrderConfirmation(order.id, pdf);
    if (!delivery || delivery.accepted.length === 0 || delivery.rejected.length > 0) {
      console.error(`[INVOICE] confirmation for ${order.orderNumber} was not accepted:`, delivery);
    }
  }

  return Response.json({
    ok: true,
    orderId: order.id,
    orderNumber: order.orderNumber,
    totalAmount: order.totalAmount,
    invoiceNumber,
    cylindersBorrowed,
    fgasPending: false,
    // A guest's way back to this order (the confirmation page); never sent for a signed-in buyer.
    ...(isGuest && accessToken ? { accessToken } : {}),
  });
}

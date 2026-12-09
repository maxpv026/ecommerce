import "server-only";

import { randomBytes } from "node:crypto";
import prisma from "@/lib/prisma";
import type { FgasMediaType } from "@/lib/fgas";
import { bytesMatchDeclaredType } from "@/lib/fgasVision";
import { storeCertificate } from "@/lib/fgasStorage";
import { issueInvoiceForOrder } from "@/lib/invoicing";
import { absoluteUrl } from "@/lib/siteUrl";

/**
 * F-Gas verification of ONE order (EU 2024/573) — the path for buyers whose
 * account has no certificate in force: guests, and signed-in buyers who
 * haven't verified one. The order is RESERVED (stock held), not sold:
 *
 *   PENDING_VERIFICATION  a document was uploaded, or the buyer will send it
 *                         to the manager on WhatsApp
 *   VERIFIED              an admin approved it (Telegram button or /admin):
 *                         only now is the invoice issued and emailed, and
 *                         only now may the order move past packing
 *                         (lib/shipping/update refuses dispatch before)
 *   REJECTED              an admin refused it; the buyer can upload again at
 *                         /fgas-upload/<token>, which puts it back to PENDING
 *
 * The buyer's account certificate (User.fGasStatus) is a different thing and
 * is never changed from here: approving one order's document proves nothing
 * about the next order placed with that email.
 */

/** After the browser's compression (~2 MB target), with headroom for a phone that skipped it. */
export const ORDER_FGAS_MAX_IMAGE_BYTES = 3 * 1024 * 1024;
/** PDFs are sent as they are; Vercel's request body limit is 4.5 MB. */
export const ORDER_FGAS_MAX_PDF_BYTES = 4 * 1024 * 1024;
const ACCEPTED: readonly FgasMediaType[] = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

export type OrderFgasFileError = "UNSUPPORTED_TYPE" | "TOO_LARGE" | "CORRUPT_FILE";

export interface OrderFgasFile {
  bytes: Uint8Array;
  contentType: FgasMediaType;
  /** Display name only (sanitised); storage keys are random. */
  name: string;
}

/** Type allowlist, size by type, and the bytes must really be that type (magic numbers). */
export async function readOrderFgasFile(file: File): Promise<{ ok: true; file: OrderFgasFile } | { ok: false; code: OrderFgasFileError }> {
  const type = (file.type === "image/jpg" ? "image/jpeg" : file.type) as FgasMediaType;
  if (!ACCEPTED.includes(type)) return { ok: false, code: "UNSUPPORTED_TYPE" };
  const limit = type === "application/pdf" ? ORDER_FGAS_MAX_PDF_BYTES : ORDER_FGAS_MAX_IMAGE_BYTES;
  if (file.size === 0) return { ok: false, code: "CORRUPT_FILE" };
  if (file.size > limit) return { ok: false, code: "TOO_LARGE" };
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!bytesMatchDeclaredType(bytes, type)) return { ok: false, code: "CORRUPT_FILE" };
  const name = (file.name || "certificate").replace(/[^\p{L}\p{N}._ -]+/gu, "_").slice(-120);
  return { ok: true, file: { bytes, contentType: type, name } };
}

/** The secret behind /fgas-upload/<token>: 192 random bits, URL-safe. */
export const newLinkToken = () => randomBytes(24).toString("base64url");
export const isLinkToken = (value: string) => /^[A-Za-z0-9_-]{32}$/.test(value);

/** The buyer's re-upload / order-status page, in their language. */
export const linkUrl = (token: string, locale?: string | null) => absoluteUrl(`/fgas-upload/${token}`, locale ?? undefined);

/** Normalised certificate number as typed (or null). */
export const cleanCertificateNumber = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim().replace(/\s+/g, " ").slice(0, 80) : null);

/** Stores the document (private, encrypted — lib/fgasStorage) and puts the order back to PENDING_VERIFICATION. */
export async function attachOrderDocument(orderId: string, file: OrderFgasFile, certificateNumber: string | null): Promise<boolean> {
  const order = await prisma.order.findUnique({ where: { id: orderId }, select: { userId: true, fgasVerificationStatus: true, paymentStatus: true } });
  // A VERIFIED order needs nothing more; a cancelled one can't be revived by an upload.
  if (!order || order.fgasVerificationStatus === "VERIFIED" || order.paymentStatus === "FAILED") return false;
  const stored = await storeCertificate(file.bytes, file.contentType, order.userId);
  await prisma.order.update({
    where: { id: orderId },
    data: {
      fgasVerificationStatus: "PENDING_VERIFICATION",
      fgasVerificationMethod: "UPLOAD",
      fgasCertificatePath: stored.url,
      fgasCertificateMime: file.contentType,
      fgasCertificateName: file.name,
      fgasVerifiedAt: null,
      fgasVerifiedBy: null,
      ...(certificateNumber ? { fgasCertificateNumber: certificateNumber } : {}),
    },
  });
  return true;
}

export type OrderFgasDecisionError = "NOT_FOUND" | "ALREADY_VERIFIED" | "ALREADY_REJECTED" | "NOT_PENDING" | "CANCELLED";

/**
 * Approves the order's F-Gas proof. Idempotent: the status flip is the claim,
 * so a double-tapped Telegram button (or Telegram + /admin at once) issues one
 * invoice and one email. The invoice and its email follow — post-decision
 * steps that never undo the approval if they fail (issueInvoiceForOrder is
 * idempotent; a support tool can re-run it).
 */
export async function approveOrderFgas(orderId: string, adminUserId: string): Promise<{ ok: true; invoiceNumber: string | null } | { ok: false; code: OrderFgasDecisionError }> {
  const { count } = await prisma.order.updateMany({
    where: { id: orderId, fgasVerificationStatus: { in: ["PENDING_VERIFICATION", "REJECTED"] }, paymentStatus: { not: "FAILED" } },
    data: { fgasVerificationStatus: "VERIFIED", fgasVerifiedAt: new Date(), fgasVerifiedBy: adminUserId },
  });
  if (count === 0) return { ok: false, code: await whyNot(orderId) };

  let invoiceNumber: string | null = null;
  try {
    invoiceNumber = (await issueInvoiceForOrder(orderId)).invoiceNumber;
  } catch (error) {
    console.error(`[order-fgas] invoice for ${orderId} failed after approval:`, error);
  }
  if (invoiceNumber) {
    let pdf: Buffer | null = null;
    try {
      const { generateInvoicePdfBuffer } = await import("@/lib/pdf");
      pdf = await generateInvoicePdfBuffer(orderId);
    } catch (error) {
      console.error(`[order-fgas] invoice PDF for ${orderId} failed:`, error);
    }
    const { sendOrderConfirmation } = await import("@/lib/orderEmails");
    await sendOrderConfirmation(orderId, pdf);
  }
  return { ok: true, invoiceNumber };
}

/**
 * Rejects the order's F-Gas proof (only while it is pending: an approved
 * order already has its invoice). The order stays reserved; the buyer is
 * emailed their re-upload link, which an upload turns back into PENDING.
 */
export async function rejectOrderFgas(orderId: string, adminUserId: string): Promise<{ ok: true; uploadUrl: string } | { ok: false; code: OrderFgasDecisionError }> {
  const current = await prisma.order.findUnique({ where: { id: orderId }, select: { fgasUploadToken: true, user: { select: { locale: true } } } });
  if (!current) return { ok: false, code: "NOT_FOUND" };
  const token = current.fgasUploadToken ?? newLinkToken();
  const { count } = await prisma.order.updateMany({
    where: { id: orderId, fgasVerificationStatus: "PENDING_VERIFICATION", paymentStatus: { not: "FAILED" } },
    data: { fgasVerificationStatus: "REJECTED", fgasVerifiedAt: new Date(), fgasVerifiedBy: adminUserId, fgasUploadToken: token },
  });
  if (count === 0) return { ok: false, code: await whyNot(orderId) };
  const uploadUrl = linkUrl(token, current.user.locale);
  const { sendOrderFgasRejectedEmail } = await import("@/lib/orderEmails");
  await sendOrderFgasRejectedEmail(orderId, uploadUrl);
  return { ok: true, uploadUrl };
}

async function whyNot(orderId: string): Promise<OrderFgasDecisionError> {
  const o = await prisma.order.findUnique({ where: { id: orderId }, select: { fgasVerificationStatus: true, paymentStatus: true } });
  if (!o) return "NOT_FOUND";
  if (o.paymentStatus === "FAILED") return "CANCELLED";
  if (o.fgasVerificationStatus === "VERIFIED") return "ALREADY_VERIFIED";
  if (o.fgasVerificationStatus === "REJECTED") return "ALREADY_REJECTED";
  return "NOT_PENDING";
}

/** The order behind a link token, for the re-upload page (null for anything else). */
export async function orderForLinkToken(token: string) {
  if (!isLinkToken(token)) return null;
  return prisma.order.findUnique({
    where: { fgasUploadToken: token },
    select: {
      id: true,
      orderNumber: true,
      createdAt: true,
      totalAmount: true, vatRate: true, shippingAmount: true, vatTreatment: true, vatCheck: true,
      paymentStatus: true,
      fgasVerificationStatus: true,
      fgasVerificationMethod: true,
      fgasCertificateName: true,
      fgasCertificateNumber: true,
      user: { select: { email: true, name: true, companyName: true, phone: true, locale: true } },
      items: { select: { quantity: true, priceAtPurchase: true, taxInclusive: true, depositAtPurchase: true, product: { select: { name: true, sku: true, weightKg: true, containerType: true } } } },
    },
  });
}

import "server-only";

import { z } from "zod";
import prisma from "@/lib/prisma";
import { isValidCompanyId } from "@/lib/profilePrefs";
import { countryCodeOf, countryName } from "@/lib/countries";

/**
 * Guest checkout: an order without signing in.
 *
 * Everything after checkout (invoice, cylinder-deposit ledger, order emails,
 * admin views) belongs to a User row, so a guest order gets one too: a
 * lightweight, password-less row for the email they typed. It can't sign in
 * — no password, no Google link, email never verified — and nothing from it
 * is ever shown to whoever types that email next.
 *
 *   • An email that already has a real account (verified, or linked to
 *     Google) is refused with ACCOUNT_EXISTS: they sign in instead, so a
 *     stranger can't add orders to someone's account, and a certificate on
 *     that account is never applied to an anonymous order.
 *   • Registering (or "Continue with Google") with that email later proves
 *     ownership and turns the row into a real account, orders included —
 *     lib/actions/otp and auth.ts already treat an unverified row that way.
 *   • F-Gas: a guest order never uses an account certificate
 *     (prepareOrder useAccountCertificate: false) — it is verified on its
 *     own (lib/orderFgas).
 */

const text = (max: number) => z.string().trim().max(max);

export const GuestDetails = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  name: text(120).min(2),
  phone: text(40).min(6).regex(/^[\d\s+()./-]+$/),
  companyName: text(160).optional().transform((v) => v || null),
  vatNumber: text(40)
    .optional()
    .transform((v) => v || null)
    .refine((v) => v === null || isValidCompanyId(v), "vatNumber"),
  street: text(200).min(3),
  postalCode: text(20).min(2),
  city: text(120).min(2),
  country: text(80).min(2),
});
export type GuestDetailsInput = z.input<typeof GuestDetails>;
export type GuestDetailsValue = z.output<typeof GuestDetails>;

export type GuestBuyerResult = { ok: true; userId: string; addressId: string } | { ok: false; code: "ACCOUNT_EXISTS" };

/** A row nobody can sign in to: never verified, no password-less provider link. */
export const isGuestRow = (row: { emailVerified: Date | null; _count?: { accounts: number } }) => row.emailVerified === null && (row._count?.accounts ?? 0) === 0;

/** Finds or creates the guest row for this order and records its delivery address. */
export async function resolveGuestBuyer(d: GuestDetailsValue, locale: string): Promise<GuestBuyerResult> {
  const existing = await prisma.user.findFirst({
    where: { email: { equals: d.email, mode: "insensitive" } },
    select: { id: true, emailVerified: true, lockedAt: true, _count: { select: { accounts: true } } },
  });
  if (existing && (!isGuestRow(existing) || existing.lockedAt)) return { ok: false, code: "ACCOUNT_EXISTS" };

  // The latest checkout's details are the invoice's (lib/pdf reads the row when the invoice is issued).
  const profile = { name: d.name, phone: d.phone, companyName: d.companyName, vatNumber: d.vatNumber };
  const user = existing
    ? await prisma.user.update({ where: { id: existing.id }, data: profile, select: { id: true } })
    : await prisma.user.create({
        data: {
          email: d.email,
          ...profile,
          locale,
          // Only transactional mail for an address nobody has confirmed: no
          // restock / abandoned-cart / back-in-stock / expiry reminders.
          notifyBackInStock: false,
          notifyRestockReminders: false,
          notifyAbandonedCart: false,
          notifyFgasExpiry: false,
        },
        select: { id: true },
      });

  // The checkout sends an ISO code (its country list); the address keeps the readable English name.
  const code = countryCodeOf(d.country);
  const country = code ? countryName(code, "en") : d.country;
  const address = await prisma.address.create({
    data: {
      userId: user.id,
      title: d.companyName ?? d.name,
      recipientName: d.companyName ? `${d.companyName} · ${d.name}` : d.name,
      street: d.street,
      postalCode: d.postalCode,
      city: d.city,
      country,
      phone: d.phone,
      fullAddress: `${d.street}, ${d.postalCode} ${d.city}, ${country}`,
      kind: "SHIPPING",
    },
    select: { id: true },
  });
  return { ok: true, userId: user.id, addressId: address.id };
}

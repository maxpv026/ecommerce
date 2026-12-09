import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { redirect } from "@/i18n/navigation";
import prisma from "@/lib/prisma";
import AppChrome from "@/components/AppChrome";
import CheckoutSuccessPage, { type PlacedOrderSummary } from "@/components/CheckoutSuccessPage";
import PurchaseTracker from "@/components/analytics/PurchaseTracker";
import { bankTransferDetails } from "@/lib/bankTransfer";
import { orderBreakdown } from "@/lib/orderTotals";
import { isLinkToken } from "@/lib/orderFgas";
import { isPricedPerKg } from "@/lib/pricing";
import { sizeLabel } from "@/lib/productFamily";
import { epcPayload, epcQrSvg } from "@/lib/epcQr";

export const metadata: Metadata = {
  title: "Payment details — My Energy",
  description: "Your order is reserved and awaiting payment by bank transfer.",
  // Nothing here should be indexed: it is one customer's order.
  robots: { index: false, follow: false },
};

interface CheckoutSuccessRouteProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ orderId?: string; t?: string }>;
}

const GAS = new Set(["cylinders", "blends"]);

/**
 * /checkout/success — step 3 of 3: the bank-transfer terminal for one order.
 * Everything on it is read from the stored order (the same figures the
 * invoice PDF prints, via orderBreakdown) and the configured receiving
 * account (lib/bankTransfer). The EPC QR code is rendered here, on the server.
 */
export default async function CheckoutSuccessRoute({ params, searchParams }: CheckoutSuccessRouteProps) {
  const { locale } = await params;
  const { orderId, t: linkToken } = await searchParams;
  const session = await auth();
  const userId = session?.user?.id;
  // A guest's way in is the order's secret link token (lib/orderFgas), from
  // checkout's redirect or the emailed link — never the order id alone.
  const token = linkToken && isLinkToken(linkToken) ? linkToken : null;

  if (!userId && !token) {
    redirect({ href: { pathname: "/auth", query: { callbackUrl: "/checkout" } }, locale });
    // redirect() throws, but return anyway: an undefined userId would match ANY row below.
    return null;
  }
  // No order id: reached directly rather than through checkout.
  if (!orderId) redirect({ href: "/profile/orders", locale });

  // Scoped by the session's user or the link token — an order id in the query string is not authorisation.
  const order = await prisma.order.findFirst({
    where: { id: orderId, OR: [...(userId ? [{ userId }] : []), ...(token ? [{ fgasUploadToken: token }] : [])] },
    select: {
      id: true,
      orderNumber: true,
      totalAmount: true, vatRate: true, shippingAmount: true, vatTreatment: true, vatCheck: true,
      createdAt: true,
      estimatedDelivery: true,
      shippingAddress: true,
      customerNote: true,
      paymentStatus: true,
      paymentReportedAt: true,
      paymentReportedRef: true,
      invoice: { select: { id: true, invoiceNumber: true } },
      address: { select: { recipientName: true, fullAddress: true, phone: true } },
      fgasVerificationStatus: true,
      fgasVerificationMethod: true,
      fgasCertificateName: true,
      fgasUploadToken: true,
      user: { select: { email: true, name: true, companyName: true, phone: true, emailVerified: true } },
      items: {
        select: {
          id: true,
          quantity: true,
          backorderQty: true,
          priceAtPurchase: true, taxInclusive: true,
          depositAtPurchase: true,
          weightKgAtPurchase: true,
          product: { select: { sku: true, name: true, weight: true, gwpClass: true, containerType: true, category: true } },
        },
      },
    },
  });
  if (!order) notFound();

  const lines = order.items.map((i) => ({ priceAtPurchase: Number(i.priceAtPurchase), quantity: i.quantity, depositAtPurchase: Number(i.depositAtPurchase), taxInclusive: i.taxInclusive }));
  const breakdown = orderBreakdown(lines, Number(order.totalAmount), { vatRate: order.vatRate, shippingAmount: order.shippingAmount });
  const bank = bankTransferDetails();
  const payload = epcPayload(bank, breakdown.total, order.orderNumber);

  const summary: PlacedOrderSummary = {
    id: order.id,
    orderNumber: order.orderNumber,
    createdAt: order.createdAt.toISOString(),
    estimatedDelivery: order.estimatedDelivery.toISOString(),
    // The frozen copy is the truth; the live relation only for orders placed before it existed.
    shippingAddress: order.shippingAddress ?? (order.address ? `${order.address.recipientName}\n${order.address.fullAddress}` : null),
    phone: order.address?.phone ?? null,
    customerNote: order.customerNote,
    paid: order.paymentStatus === "PAID",
    reported: order.paymentReportedAt ? { at: order.paymentReportedAt.toISOString(), reference: order.paymentReportedRef } : null,
    invoice: order.invoice ? { id: order.invoice.id, number: order.invoice.invoiceNumber } : null,
    breakdown,
    vatTreatment: order.vatTreatment,
    items: order.items.map((i) => ({
      id: i.id,
      name: i.product.name,
      quantity: i.quantity,
      unitPrice: Number(i.priceAtPurchase),
      weightKg: Number(i.weightKgAtPurchase),
      containerType: i.product.containerType,
      pricedPerKg: GAS.has(i.product.category ?? ""),
      safety: i.product.gwpClass && i.product.gwpClass !== "n/a" ? i.product.gwpClass : null,
      backorderQty: i.backorderQty,
    })),
  };

  // GA4 purchase (components/analytics/PurchaseTracker): the invoice number
  // is the transaction id; value is the items' net subtotal (gas, ex VAT —
  // the same basis as view_item / add_to_cart / begin_checkout), with tax and
  // shipping as their own parameters; the refundable deposit is not revenue.
  // item_variant is the pack label the cart used (StoreProduct.weightLabel).
  const purchase = {
    transaction_id: order.invoice?.invoiceNumber ?? order.orderNumber,
    currency: "EUR" as const,
    value: breakdown.subtotal,
    tax: breakdown.vat,
    shipping: breakdown.shipping,
    items: order.items.map((i) => ({
      item_id: i.product.sku,
      item_name: i.product.name,
      item_variant: isPricedPerKg(i.product.category)
        ? sizeLabel(Number(i.weightKgAtPurchase), i.product.containerType)
        : i.product.weight,
      price: Number(i.priceAtPurchase),
      quantity: i.quantity,
    })),
  };

  // Google Ads conversion: the order's NET amount — what the invoice totals
  // before VAT (gas, ADR freight and the cylinder deposit) — keyed by the
  // order id so Ads counts it once.
  const conversion = { orderId: order.id, valueNet: Math.round((breakdown.total - breakdown.vat) * 100) / 100 };

  return (
    <AppChrome>
      <PurchaseTracker purchase={purchase} conversion={conversion} />
      <CheckoutSuccessPage
        order={summary}
        bank={bank}
        qr={payload ? { payload, svg: await epcQrSvg(payload) } : null}
        guest={!userId || order.user.emailVerified === null}
        buyer={{ email: order.user.email ?? "", company: order.user.companyName ?? order.user.name ?? "", phone: order.user.phone ?? order.address?.phone ?? "" }}
        fgas={
          order.fgasVerificationStatus === "PENDING_VERIFICATION" || order.fgasVerificationStatus === "REJECTED"
            ? {
                status: order.fgasVerificationStatus,
                method: order.fgasVerificationMethod,
                hasDocument: Boolean(order.fgasCertificateName),
                uploadPath: order.fgasUploadToken ? `/fgas-upload/${order.fgasUploadToken}` : null,
              }
            : null
        }
      />
    </AppChrome>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import AppChrome from "@/components/AppChrome";
import FgasUploadForm from "@/components/fgas/FgasUploadForm";
import { orderForLinkToken } from "@/lib/orderFgas";
import { orderBreakdown } from "@/lib/orderTotals";

export const metadata: Metadata = {
  title: "F-Gas certificate — My Energy",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

/**
 * /fgas-upload/<token> — the buyer's own page for one order (lib/orderFgas):
 * its F-Gas status and, while it still needs one, a document upload (with
 * the WhatsApp alternative). The secret token in the URL is the access — a
 * guest has no account to sign in to — so the page shows nothing beyond this
 * order, and is never indexed.
 */
export default async function FgasUploadRoute({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { token } = await params;
  const order = await orderForLinkToken(token);
  if (!order) notFound();
  const b = orderBreakdown(
    order.items.map((i) => ({ priceAtPurchase: Number(i.priceAtPurchase), quantity: i.quantity, depositAtPurchase: Number(i.depositAtPurchase), taxInclusive: i.taxInclusive })),
    Number(order.totalAmount),
    { vatRate: order.vatRate, shippingAmount: order.shippingAmount }
  );
  return (
    <AppChrome>
      <FgasUploadForm
        token={token}
        order={{
          number: order.orderNumber,
          status: order.paymentStatus === "FAILED" ? "CANCELLED" : (order.fgasVerificationStatus ?? "NONE"),
          hasDocument: Boolean(order.fgasCertificateName),
          documentName: order.fgasCertificateName,
          certificateNumber: order.fgasCertificateNumber,
          total: b.total,
          items: order.items.map((i) => ({ name: i.product.name, weightKg: i.product.weightKg, containerType: i.product.containerType, quantity: i.quantity })),
        }}
        buyer={{ email: order.user.email ?? "", company: order.user.companyName ?? order.user.name ?? "", phone: order.user.phone ?? "" }}
      />
    </AppChrome>
  );
}

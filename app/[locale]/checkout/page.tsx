import type { Metadata } from "next";
import { auth } from "@/auth";
import AppChrome from "@/components/AppChrome";
import CheckoutPage from "@/components/CheckoutPage";
import { getFgasSummary } from "@/lib/fgasAccount";
import { getProducts, getUserAddresses } from "@/lib/data";
import { bankTransferDetails } from "@/lib/bankTransfer";
import prisma from "@/lib/prisma";

export const metadata: Metadata = {
  title: "Checkout — My Energy",
  description: "Confirm your delivery details and place your refrigerant order.",
};

interface CheckoutRouteProps {
  params: Promise<{ locale: string }>;
}

export default async function CheckoutRoute({ params }: CheckoutRouteProps) {
  await params;
  const session = await auth();
  const userId = session?.user?.id;

  // Guest checkout (lib/guestCheckout): no sign-in wall. Contact and delivery
  // are typed on the page; F-Gas is proven for the order itself. Nothing
  // account-scoped is read — a guest sees no addresses, profile or certificate.
  if (!userId) {
    const products = await getProducts();
    return (
      <AppChrome>
        <CheckoutPage
          guest
          addresses={[]}
          products={products}
          fgas={null}
          payer={{ name: null, email: "", companyName: null, vatNumber: null, billingEmail: null }}
          bankName={bankTransferDetails().bank}
        />
      </AppChrome>
    );
  }

  // Whether the certificate matters depends on what's in the basket, which
  // only the browser knows: a tools-only or hydrocarbon basket needs none.
  // The effective status goes to the client: in force → it authorises the
  // order; not → the buyer proves it for this order (upload / WhatsApp) and
  // the order is reserved until an admin verifies it (lib/orderFgas).
  const [addresses, products, fgas, payer] = await Promise.all([
    getUserAddresses(userId),
    getProducts(),
    getFgasSummary(userId),
    // The invoice is addressed from these (lib/pdf reads the user row when it renders).
    prisma.user.findUnique({ where: { id: userId }, select: { name: true, email: true, companyName: true, vatNumber: true, billingEmail: true } }),
  ]);

  return (
    <AppChrome>
      <CheckoutPage
        addresses={addresses}
        products={products}
        fgas={fgas}
        payer={{ name: payer?.name ?? null, email: payer?.email ?? "", companyName: payer?.companyName ?? null, vatNumber: payer?.vatNumber ?? null, billingEmail: payer?.billingEmail ?? null }}
        bankName={bankTransferDetails().bank}
      />
    </AppChrome>
  );
}

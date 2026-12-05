import { auth } from "@/auth";
import prisma from "@/lib/prisma";
import { requirePermission } from "@/lib/admin/permissions";
import { readCertificate } from "@/lib/fgasStorage";

/**
 * GET /api/admin/orders/<id>/fgas-document[?download=1] — the F-Gas document
 * a buyer uploaded for one order (lib/orderFgas), to staff with orders.view.
 *
 * Stored private and encrypted (lib/fgasStorage); this authenticated route is
 * the only way out — no public or pre-signed URL exists to leak.
 */
export const dynamic = "force-dynamic";

const EXT: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const text = (body: string, status: number) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

export async function GET(request: Request, ctx: RouteContext<"/api/admin/orders/[id]/fgas-document">) {
  const { id } = await ctx.params;
  const session = await auth();
  const guard = await requirePermission(session?.user?.id, "orders.view");
  if (!guard.ok) return text("Not authorised.", guard.code === "UNAUTHENTICATED" ? 401 : 403);

  const order = await prisma.order.findUnique({ where: { id }, select: { orderNumber: true, fgasCertificatePath: true } });
  if (!order?.fgasCertificatePath) return text("No document on this order.", 404);
  const file = await readCertificate(order.fgasCertificatePath).catch((error) => {
    console.error(`[order-fgas] could not read the document of ${order.orderNumber}:`, error);
    return null;
  });
  if (!file) return text("The document couldn't be retrieved.", 404);

  const download = new URL(request.url).searchParams.get("download") === "1";
  return new Response(file.body, {
    status: 200,
    headers: {
      "Content-Type": file.contentType,
      ...(file.size !== null ? { "Content-Length": String(file.size) } : {}),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="fgas-${order.orderNumber}.${EXT[file.contentType] ?? "bin"}"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}

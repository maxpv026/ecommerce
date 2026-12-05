import { withinActionLimit } from "@/lib/actionRateLimit";
import { attachOrderDocument, cleanCertificateNumber, orderForLinkToken, readOrderFgasFile } from "@/lib/orderFgas";
import { alertOrderFgas } from "@/lib/telegram/orderFgas";

/**
 * POST /api/fgas-upload/<token> — multipart `fgasDocument` (+ optional
 * `certificateNumber`): a new F-Gas document for the order behind a secret
 * link (lib/orderFgas). The link is the credential (no sign-in: guests have
 * no account), so it is rate limited and only accepts a file while the order
 * still needs one. The upload puts the order back to PENDING_VERIFICATION
 * and sends the file to the admins with fresh ✅ / ❌ buttons.
 *
 *   200 { ok: true }
 *   4xx { ok: false, code }
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const fail = (code: string, status: number) => Response.json({ ok: false, code }, { status });
const FILE_ERROR = { UNSUPPORTED_TYPE: ["FGAS_FILE_UNSUPPORTED", 415], TOO_LARGE: ["FGAS_FILE_TOO_LARGE", 413], CORRUPT_FILE: ["FGAS_FILE_CORRUPT", 400] } as const;

export async function POST(request: Request, ctx: RouteContext<"/api/fgas-upload/[token]">) {
  if (!(await withinActionLimit("fgas-upload", { limit: 8, windowMs: 10 * 60_000 }))) return fail("RATE_LIMITED", 429);
  const { token } = await ctx.params;
  const order = await orderForLinkToken(token);
  if (!order) return fail("NOT_FOUND", 404);
  if (order.paymentStatus === "FAILED") return fail("CANCELLED", 409);
  if (order.fgasVerificationStatus === "VERIFIED") return fail("ALREADY_VERIFIED", 409);
  if (order.fgasVerificationStatus === null) return fail("NOT_REQUIRED", 409);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("INVALID_INPUT", 400);
  }
  const upload = form.get("fgasDocument");
  if (!(upload instanceof File) || upload.size === 0) return fail("FGAS_DOCUMENT_REQUIRED", 400);
  const read = await readOrderFgasFile(upload);
  if (!read.ok) {
    const [code, status] = FILE_ERROR[read.code];
    return fail(code, status);
  }

  const certificateNumber = cleanCertificateNumber(form.get("certificateNumber"));
  const attached = await attachOrderDocument(order.id, read.file, certificateNumber);
  if (!attached) return fail("ALREADY_VERIFIED", 409);
  await alertOrderFgas(order.id, { bytes: read.file.bytes, contentType: read.file.contentType, name: read.file.name });
  return Response.json({ ok: true });
}

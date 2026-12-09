import "server-only";
import type { ViesResult } from "@/lib/vat";

/**
 * Confirms an EU VAT id in the European Commission's VIES register (its
 * public REST service), as the seller must before zero-rating an
 * intra-Community supply. VALID / INVALID, or UNAVAILABLE when the service
 * or the member state's register doesn't answer in time — the caller then
 * applies 0% provisionally and flags the order (lib/vat).
 *
 * VIES_API_BASE overrides the endpoint (tests point it at a mock).
 */
const BASE = () => process.env.VIES_API_BASE?.trim().replace(/\/+$/, "") || "https://ec.europa.eu/taxation_customs/vies/rest-api";

export async function checkVies(vatId: string): Promise<ViesResult> {
  const country = vatId.slice(0, 2);
  const number = vatId.slice(2);
  try {
    const res = await fetch(`${BASE()}/ms/${encodeURIComponent(country)}/vat/${encodeURIComponent(number)}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });
    if (!res.ok) return "UNAVAILABLE";
    const body = (await res.json().catch(() => null)) as { isValid?: boolean; userError?: string } | null;
    if (body?.isValid === true) return "VALID";
    // VIES answers isValid:false with userError "MS_UNAVAILABLE" / "TIMEOUT" / … when it couldn't ask the register.
    if (body?.isValid === false && (!body.userError || body.userError === "VALID" || body.userError === "INVALID")) return "INVALID";
    return "UNAVAILABLE";
  } catch {
    return "UNAVAILABLE";
  }
}

/**
 * Estimated ADR transit from the Brno warehouse, in business days after
 * dispatch — the owner's figures, and the only place they are defined for
 * the product page, the delivery FAQ and /shipping. Estimates, never a
 * promise (terms § 5). Countries without a figure are confirmed on the
 * proforma invoice. Client-safe.
 */
export interface Transit {
  country: string;
  min: number;
  max: number;
}

export const TRANSIT: readonly Transit[] = [
  { country: "CZ", min: 1, max: 2 },
  { country: "SK", min: 2, max: 3 },
  { country: "DE", min: 2, max: 4 },
  { country: "AT", min: 2, max: 4 },
  { country: "PL", min: 2, max: 4 },
];

/** "2–4" */
export const transitRange = (t: Pick<Transit, "min" | "max">) => `${t.min}–${t.max}`;

export const transitTo = (country: string | null | undefined): Transit | null => TRANSIT.find((t) => t.country === country) ?? null;

/** The {cz} / {sk} / {de} placeholders of the delivery FAQ (DE, AT and PL share one range). */
export const transitValues = () => {
  const of = (c: string) => transitRange(transitTo(c)!);
  return { cz: of("CZ"), sk: of("SK"), de: of("DE") };
};

/** "CZ 1–2 · SK 2–3 · DE / AT / PL 2–4", leaving out the country shown separately. */
export function transitShort(except?: string | null): string {
  const byRange = new Map<string, string[]>();
  for (const t of TRANSIT) if (t.country !== except) byRange.set(transitRange(t), [...(byRange.get(transitRange(t)) ?? []), t.country]);
  return [...byRange].map(([range, codes]) => `${codes.join("\u00a0/\u00a0")}\u00a0${range}`).join(" · ");
}

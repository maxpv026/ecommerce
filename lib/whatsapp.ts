/**
 * The business WhatsApp the F-Gas "Send to administrator via WhatsApp"
 * buttons open (wa.me). From NEXT_PUBLIC_WHATSAPP_NUMBER — international
 * format, digits only after normalising ("+49 151 234…" → "49151234…").
 * Inlined at build time. Unset (or not a plausible number) → the buttons
 * don't render at all: never a placeholder number.
 */
const ADMIN_WHATSAPP = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? "").replace(/\D/g, "").replace(/^00/, "");

export const hasAdminWhatsApp = () => ADMIN_WHATSAPP.length >= 8 && ADMIN_WHATSAPP.length <= 15;

/** https://wa.me/<number>?text=<encoded> — the chat opens with `text` typed in, ready to send. */
export const adminWhatsAppLink = (text: string) => `https://wa.me/${ADMIN_WHATSAPP}?text=${encodeURIComponent(text)}`;

/** "+421 944 516 078" — the number for reading (Impressum, contact blocks); null when unset. */
export function adminWhatsAppDisplay(): string | null {
  if (!hasAdminWhatsApp()) return null;
  const d = ADMIN_WHATSAPP;
  // Slovak mobile (+421 9xx xxx xxx) is the configured number's shape; any other number is shown ungrouped.
  if (/^4219\d{8}$/.test(d)) return `+421 ${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9)}`;
  return `+${d}`;
}

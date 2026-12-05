/**
 * The name a greeting addresses someone by — never a raw email address.
 *
 * The home hero printed `name.split(" ")[0] || email`, so an account
 * registered with email + password (no name yet) was greeted with its full
 * address in 40px type. One unbreakable 30–70-character word widened the
 * phone's layout viewport, and Safari zoomed the whole page out to fit it.
 *
 *   1. a profile name that isn't an email → its first word
 *   2. otherwise the email's local part ("gordey.tereschyk@…" → "gordey.tereschyk")
 *   3. nothing usable → null (the greeting stands alone)
 *
 * Capped at MAX characters with an ellipsis; the heading also wraps
 * anywhere, so even the cap can't stretch a 320px screen.
 */
const MAX = 24;

const cap = (text: string) => (text.length > MAX ? `${text.slice(0, MAX - 1).trimEnd()}…` : text);

export function greetingName(name: string | null | undefined, email: string | null | undefined): string | null {
  const trimmed = name?.trim();
  if (trimmed && !trimmed.includes("@")) return cap(trimmed.split(/\s+/)[0]);
  const local = (trimmed || email?.trim() || "").split("@")[0]?.trim();
  return local ? cap(local) : null;
}

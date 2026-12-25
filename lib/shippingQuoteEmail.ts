import "server-only";

import { emailContext } from "@/lib/email/context";
import { sendHtmlEmail } from "@/lib/mail";
import { countryName } from "@/lib/countries";
import type { ShippingQuoteLead } from "@/lib/telegram/cards";

/**
 * The owner's copy of a "Get exact ADR shipping quote" request, to
 * ADMIN_EMAIL (staff-facing, English). Never throws: the request is already
 * saved and also goes to Telegram.
 */
export async function emailShippingQuote(lead: ShippingQuoteLead): Promise<boolean> {
  const to = process.env.ADMIN_EMAIL?.trim();
  if (!to) {
    console.error(`[quotes] shipping quote ${lead.reference} saved, but ADMIN_EMAIL is not set — nobody was emailed.`);
    return false;
  }
  try {
    const c = await emailContext("en", "SupportEmail");
    const goods = lead.goods.map((g) => `${g.qty}× ${g.name} — ${g.variant} (${g.sku})`).join("\n");
    const contact = lead.email || lead.phone;
    const digits = lead.phone.replace(/\D/g, "");
    const subject = `ADR shipping quote ${lead.reference}: ${lead.country} ${lead.postalCode}, ${lead.goods.map((g) => `${g.qty}× ${g.name} ${g.variant}`).join(", ")}`.replace(/[\r\n]+/g, " ").slice(0, 200);
    const { html, text } = c.render({
      subject,
      preview: `Delivery to ${countryName(lead.country, "en")} ${lead.postalCode}. Reply to ${contact}.`,
      reference: lead.reference,
      kicker: { label: "Shipping quote", tone: "brand" },
      heading: "A buyer is waiting for an ADR shipping price",
      blocks: [
        {
          kind: "facts",
          title: "Request",
          rows: [
            { label: "Products", value: goods },
            { label: "Deliver to", value: `${countryName(lead.country, "en")} (${lead.country}), postal code ${lead.postalCode}` },
            { label: lead.email ? "Email" : "Phone / WhatsApp", value: contact },
            { label: "Language", value: lead.locale ?? "—" },
            { label: "Sent from", value: `${lead.source}${lead.registered ? " · signed-in customer" : " · guest"}` },
          ],
        },
        { kind: "text", text: "The site promises an answer within 1–2 business hours. No price was shown to the buyer." },
        ...(lead.email
          ? [{ kind: "cta" as const, label: "Reply by email →", href: `mailto:${lead.email}?subject=${encodeURIComponent(`ADR shipping quote ${lead.reference}`)}` }]
          : digits.length >= 8
            ? [{ kind: "cta" as const, label: "Reply on WhatsApp →", href: `https://wa.me/${digits}` }]
            : []),
      ],
      footer: { reason: "Sent to ADMIN_EMAIL because a buyer asked for a shipping quote." },
    });
    await sendHtmlEmail({ to, subject, html, text });
    return true;
  } catch (error) {
    console.error(`[quotes] shipping quote email ${lead.reference} failed:`, error);
    return false;
  }
}

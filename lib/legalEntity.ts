import { COMPANY, registeredOffice } from "@/lib/companyEntity";
import { CONTACT_EMAILS } from "@/lib/brand";
import { adminWhatsAppDisplay, adminWhatsAppLink } from "@/lib/whatsapp";

/**
 * Who runs this shop, for the public pages (/legal/impressum, /legal/privacy,
 * /legal/terms, checkout, JSON-LD): the register data (lib/companyEntity)
 * with the address in the reader's language, plus the public contact
 * channels — the shop's email addresses (lib/brand) and the business
 * WhatsApp / phone number (lib/whatsapp).
 */
export function legalEntity(locale?: string) {
  return {
    ...COMPANY,
    registeredAddress: registeredOffice(locale),
    emails: [...CONTACT_EMAILS],
    whatsapp: adminWhatsAppDisplay(),
    whatsappHref: adminWhatsAppDisplay() ? adminWhatsAppLink("") : null,
  };
}

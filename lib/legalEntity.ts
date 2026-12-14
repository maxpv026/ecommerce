import { sellerDetails } from "@/lib/seller";
import { bankTransferDetails } from "@/lib/bankTransfer";
import { CONTACT_EMAILS } from "@/lib/brand";
import { adminWhatsAppDisplay, adminWhatsAppLink } from "@/lib/whatsapp";

/**
 * Who runs this shop — the legal notice (/legal/impressum). Every field comes
 * from a value the shop already prints elsewhere, so the notice can't
 * disagree with the documents:
 *
 *  • name, VAT ID   — the invoice letterhead (lib/seller, INVOICE_SELLER_*);
 *  • registration number and registered address — the payment details
 *    (lib/bankTransfer: "Registered address of the beneficiary").
 *    The letterhead's address (INVOICE_SELLER_ADDRESS) is NOT used: it
 *    reads "Sveta Nedelja 7sq", which lib/bankTransfer lists as the BANK's
 *    address (UniCredit Bulbank), not the company's;
 *  • contact — the public addresses (lib/brand) and the business WhatsApp.
 *
 * Deliberately absent until the owner supplies them — never filled with a
 * placeholder: managing director, exact legal form, register authority,
 * postal code, telephone line.
 */
export function legalEntity() {
  const seller = sellerDetails();
  const bank = bankTransferDetails();
  return {
    name: seller.name,
    registeredAddress: bank.beneficiaryAddress,
    registrationNumber: bank.registrationNumber,
    vatId: seller.vatId ?? null,
    emails: [...CONTACT_EMAILS],
    whatsapp: adminWhatsAppDisplay(),
    whatsappHref: adminWhatsAppDisplay() ? adminWhatsAppLink("") : null,
  };
}

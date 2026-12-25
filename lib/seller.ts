import { COMPANY, REGISTERED_OFFICE_LINES } from "@/lib/companyEntity";

/**
 * Everything the seller block prints — invoices, compliance reports, safety
 * data sheets, quotes, email footers. The legal identity is lib/companyEntity
 * (register data, never environment variables); only the contact address can
 * be set per deployment.
 *
 * Its own module (re-exported from lib/pdf) so an email can carry the
 * sender's identity without importing the PDF renderer.
 */
export function sellerDetails(): { name: string; addressLines: string[]; uic: string; vatId: string; email: string | undefined } {
  const smtpUser = process.env.SMTP_USER?.trim();
  return {
    name: COMPANY.name,
    addressLines: [...REGISTERED_OFFICE_LINES],
    uic: COMPANY.uic,
    vatId: COMPANY.vatId,
    // SMTP_USER only when it is an address: with Resend it is the literal
    // word "resend", which must not be printed on an invoice or SDS.
    email: process.env.INVOICE_SELLER_EMAIL?.trim() || (smtpUser?.includes("@") ? smtpUser : undefined),
  };
}

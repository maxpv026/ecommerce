"use client";

import { MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { adminWhatsAppLink, hasAdminWhatsApp } from "@/lib/whatsapp";

/**
 * "Send to administrator via WhatsApp" — opens a chat with the business
 * number (NEXT_PUBLIC_WHATSAPP_NUMBER) and `message` already typed, so the
 * buyer only attaches the photo and taps Send. Renders nothing without a
 * configured number.
 *
 * Analytics: a plain wa.me link inside [data-contact-location], so the
 * site-wide B2BClickTracker reports it once (lib/adsConversions
 * trackContactClick: GA4 `b2b_contact_click` with contact_method "whatsapp"
 * and this location, the Ads contactClick action at value 0, Meta Contact) —
 * never a purchase. `quiet` outlines it where it is an option beside a more
 * important action (checkout: placing the order). Not tracked here as well, or it would count twice.
 */
export default function WhatsAppAdminButton({ message, location, className = "", quiet = false }: { message: string; location: string; className?: string; quiet?: boolean }) {
  const t = useTranslations("FgasProof");
  if (!hasAdminWhatsApp()) return null;
  return (
    <div data-contact-location={location} className={className}>
      <a
        href={adminWhatsAppLink(message)}
        target="_blank"
        rel="noopener noreferrer"
        className={`flex w-full items-center justify-center gap-2.5 rounded-[14px] px-5 text-center font-semibold leading-tight transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-500/35 ${
          quiet
            ? "min-h-11 border border-[#128C4B]/35 bg-white/70 text-[14px] text-[#0d7a3e] hover:border-[#128C4B]/60 hover:bg-[#128C4B]/[.06] dark:border-emerald-400/30 dark:bg-transparent dark:text-emerald-300"
            : "min-h-[52px] bg-[#0f7a41] text-[15.5px] text-white shadow-[0_10px_24px_-14px_rgba(18,140,75,.9)] hover:bg-[#0c6636]"
        }`}
        data-fgas-whatsapp={location}
      >
        <MessageCircle size={20} strokeWidth={2.2} className="flex-none" />
        {t("whatsapp")}
      </a>
      <p className="m-0 mt-1.5 text-center text-[12.5px] leading-[1.45] text-slate-600 dark:text-ink-muted">{t("whatsappHint")}</p>
    </div>
  );
}

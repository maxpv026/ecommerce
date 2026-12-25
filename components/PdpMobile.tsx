"use client";

import { FileText, RotateCcw, Truck, Warehouse } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { LOCALE_COUNTRY } from "@/lib/quoteRequest";
import { transitRange, transitTo } from "@/lib/transit";
import { useVisitorCountry } from "@/lib/hooks/useVisitorCountry";

/**
 * Phones only (the desktop card keeps PdpValueStrip): what stands between
 * the price and the size selector, in two light lines. The refundable
 * packaging, then the warehouse with ONE transit estimate: the page
 * language's country, else the visitor's; without a figure (lib/transit) the
 * proforma confirms it. Every country is listed in the FAQ and on /shipping.
 */
export function PdpMobileSummary({ deposit }: { deposit: string | null }) {
  const t = useTranslations("ShippingQuote");
  const byLocale = transitTo(LOCALE_COUNTRY[useLocale()]);
  const byVisitor = transitTo(useVisitorCountry());
  const transit = byLocale ?? byVisitor;
  return (
    <div className="mt-2.5 md:hidden" data-pdp-mobile-summary>
      {deposit && (
        <p className="m-0 text-[13px] leading-[1.4] text-slate-500 dark:text-ink-muted" data-pdp-mobile-deposit>
          {t("depositLine", { deposit })}
        </p>
      )}
      <p className="m-0 mt-2.5 inline-flex max-w-full items-center gap-2 rounded-full bg-slate-900/[.045] py-1.5 pl-2.5 pr-3.5 text-[13px] font-medium leading-[1.3] text-slate-700 dark:bg-white/[.07] dark:text-slate-200" data-pdp-mobile-transit>
        <Truck size={15} strokeWidth={2} className="flex-none text-emerald-700 dark:text-emerald-400" aria-hidden />
        {transit ? t("warehouseTransit", { range: transitRange(transit) }) : t("warehouseOnly")}
      </p>
    </div>
  );
}

/** Phones only: how ordering works, below the buttons. The desktop card says the same in PdpValueStrip. */
export function PdpMobileTrust({ deposit }: { deposit: string | null }) {
  const t = useTranslations("ShippingQuote");
  const rows = [
    { key: "proforma", icon: FileText, title: t("stripProforma"), text: t("trustProforma") },
    {
      key: "warehouse",
      icon: Warehouse,
      title: t("trustWarehouseTitle"),
      text: (
        <>
          {t("trustWarehouse")}{" "}
          <Link href="/shipping" className="-my-3 inline-block py-3 font-medium text-blue-700 underline underline-offset-2 dark:text-blue-400" data-pdp-transit-link>
            {t("trustWarehouseLink")}
          </Link>
        </>
      ),
    },
    ...(deposit ? [{ key: "cylinder", icon: RotateCcw, title: t("stripCylinder"), text: t("trustCylinder", { deposit }) }] : []),
  ];
  return (
    <ul className="m-0 mt-8 flex list-none flex-col gap-5 border-t border-slate-900/[.07] p-0 pt-6 md:hidden dark:border-hairline" data-pdp-mobile-trust>
      {rows.map(({ key, icon: Icon, title, text }) => (
        <li key={key} className="flex items-start gap-3.5">
          <Icon size={19} strokeWidth={1.8} className="mt-0.5 flex-none text-slate-400 dark:text-slate-500" aria-hidden />
          <div className="min-w-0">
            <p className="m-0 text-[14.5px] font-semibold leading-[1.35] tracking-[-.01em] text-slate-900 dark:text-white">{title}</p>
            <p className="m-0 mt-0.5 text-pretty text-[13.5px] leading-[1.5] text-slate-600 dark:text-slate-300">{text}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

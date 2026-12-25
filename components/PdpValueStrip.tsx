"use client";

import { FileText, RotateCcw, Truck, Warehouse } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { countryName } from "@/lib/countries";
import { transitRange, transitShort, transitTo } from "@/lib/transit";
import { useVisitorCountry } from "@/lib/hooks/useVisitorCountry";

/**
 * What a buyer checks before adding a cylinder: where it ships from, how
 * long it takes, when they pay and what the returnable cylinder costs.
 * Shown for sizes on the shelf that ship at carrier rates, from md up (phones
 * get the two parts of ./PdpMobile instead). The transit line
 * leads with the visitor's own country (lib/transit has the figures).
 */
export default function PdpValueStrip({ deposit }: { deposit: string | null }) {
  const t = useTranslations("ShippingQuote");
  const locale = useLocale();
  const own = transitTo(useVisitorCountry());
  const days = t("businessDays");
  const items = [
    { key: "warehouse", icon: Warehouse, title: t("stripWarehouse"), text: t("stripWarehouseText") },
    {
      key: "transit",
      icon: Truck,
      title: t("stripTransit"),
      text: own ? (
        <>
          <strong className="font-semibold text-slate-900 dark:text-white">{countryName(own.country, locale)} <span className="whitespace-nowrap">{transitRange(own)} {days}</span></strong>
          {` · ${transitShort(own.country)}`}
        </>
      ) : (
        `${transitShort()} ${days}`
      ),
    },
    { key: "proforma", icon: FileText, title: t("stripProforma"), text: t("stripProformaText") },
    ...(deposit ? [{ key: "cylinder", icon: RotateCcw, title: t("stripCylinder"), text: t("stripCylinderText", { deposit }) }] : []),
  ];
  return (
    <ul className="m-0 mt-3 hidden list-none gap-x-4 gap-y-2 rounded-[16px] border border-emerald-700/15 bg-emerald-500/[.05] p-3 md:grid lg:grid-cols-2 dark:border-emerald-400/15 dark:bg-emerald-400/[.05]" data-pdp-value>
      {items.map(({ key, icon: Icon, title, text }) => (
        <li key={key} className="flex min-w-0 items-start gap-2 text-[12px] leading-[1.4] text-slate-600 dark:text-slate-300" data-pdp-value-item={key}>
          <Icon size={14} strokeWidth={2} className="mt-px flex-none text-emerald-700 dark:text-emerald-400" aria-hidden />
          <span className="min-w-0">
            <span className="font-semibold text-slate-900 dark:text-white">{title}:</span> {text}
          </span>
        </li>
      ))}
    </ul>
  );
}

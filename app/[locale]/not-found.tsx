import { ArrowRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import AppChrome from "@/components/AppChrome";
import { Link } from "@/i18n/navigation";

/** The 404 page, in the shop's own frame and the visitor's language. */
export default async function NotFound() {
  const t = await getTranslations();
  return (
    <AppChrome mobileTopBar>
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col items-center justify-center px-4 py-24 text-center sm:px-8" data-not-found>
        <p className="m-0 text-[13px] font-semibold tabular-nums tracking-[.08em] text-slate-500 dark:text-ink-muted">404</p>
        <h1 className="m-0 mt-2 text-[28px] font-semibold leading-[1.1] tracking-[-.04em] sm:text-[34px]">{t("Meta.notFoundTitle")}</h1>
        <p className="m-0 mt-3 max-w-[420px] text-[14.5px] leading-[1.6] text-slate-600 dark:text-ink-muted">{t("Meta.notFoundBody")}</p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link href="/products" className="inline-flex h-12 items-center justify-center gap-2 rounded-[14px] bg-blue-700 px-6 text-[14.5px] font-semibold tracking-[-.02em] text-white transition-colors hover:bg-blue-800">
            {t("Cart.exploreProducts")}
            <ArrowRight size={16} strokeWidth={2} />
          </Link>
          <Link href="/" className="inline-flex h-12 items-center justify-center rounded-[14px] border border-slate-900/[.12] px-6 text-[14.5px] font-semibold text-slate-700 transition-colors hover:bg-slate-900/[.04] dark:border-white/[.14] dark:text-slate-200 dark:hover:bg-white/[.06]">
            {t("ErrorBoundary.home")}
          </Link>
        </div>
      </div>
    </AppChrome>
  );
}

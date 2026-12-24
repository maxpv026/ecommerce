import type { Metadata } from "next";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import MobileAuthLayout from "@/components/MobileAuthLayout";
import DesktopAuthCard from "@/components/DesktopAuthCard";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return {
    title: `${t("Header.signIn")} — My Energy`,
    description: t("Auth.welcomeSubtitle"),
  };
}

export default function AuthPage() {
  return (
    // Holds the page open, so the footer doesn't jump when the form arrives.
    <Suspense fallback={<div className="min-h-screen" aria-hidden />}>
      <div className="block md:hidden">
        <MobileAuthLayout />
      </div>
      <div className="hidden md:block">
        <DesktopAuthCard />
      </div>
    </Suspense>
  );
}

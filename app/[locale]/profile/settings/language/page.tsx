import DesktopRedirect from "@/components/DesktopRedirect";
import MobileLanguageSwitcherLayout from "@/components/MobileLanguageSwitcherLayout";
import { localizedMetadata } from "@/lib/pageMetadata";

export const generateMetadata = localizedMetadata("LanguageSwitcher.title");

export default function LanguageSettingsPage() {
  return (
    <>
      {/* Desktop changes the interface language in Settings. */}
      <DesktopRedirect to="/profile/settings" />
      <div className="block md:hidden">
        <MobileLanguageSwitcherLayout />
      </div>
    </>
  );
}

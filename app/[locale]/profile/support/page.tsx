import DesktopRedirect from "@/components/DesktopRedirect";
import MobileSupportLayout from "@/components/MobileSupportLayout";
import { localizedMetadata } from "@/lib/pageMetadata";

export const generateMetadata = localizedMetadata("ProfileHub.helpTitle");

export default function SupportPage() {
  return (
    <>
      {/* Desktop has no help screen of its own: the profile, with the chat launcher on the storefront pages. */}
      <DesktopRedirect to="/profile" />
      <div className="block md:hidden">
        <MobileSupportLayout />
      </div>
    </>
  );
}

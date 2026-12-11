"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { subscribeConsent } from "@/lib/consent";
import { applyConsentToTags, metaTrack } from "@/lib/consentTags";

/**
 * The client half of lib/consentTags (Meta Pixel + Clarity):
 *  • loads / revokes them when the visitor changes the cookie choice;
 *  • one Meta PageView per client-side route change. The first page view is
 *    sent by the loader itself (CONSENT_TAGS_INIT or the first grant), so
 *    the path we mount on is recorded, not re-sent. Module-level, so a
 *    StrictMode double effect or a remount can't send it twice.
 */
let lastPath: string | null = null;

export default function ConsentTags() {
  const pathname = usePathname();

  useEffect(() => subscribeConsent(applyConsentToTags), []);

  useEffect(() => {
    if (lastPath === null || lastPath === pathname) {
      lastPath = pathname;
      return;
    }
    lastPath = pathname;
    metaTrack("PageView");
  }, [pathname]);

  return null;
}

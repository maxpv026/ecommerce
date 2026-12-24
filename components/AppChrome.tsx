"use client";

import { useState, type ReactNode } from "react";
import Header from "./Header";
import AuthModal from "./AuthModal";
import MobileTopBar from "./MobileTopBar";

/**
 * The app header for pages that were rendering without one.
 *
 * Several routes are mobile-first layouts whose page component's ONLY child
 * was wrapped in `block md:hidden`. Above the md breakpoint that renders
 * nothing at all — the "white screen": a document containing just the footer.
 * Five pages had it (/profile/docs, /profile/addresses, /profile/security,
 * /notifications, /search), each reported 230 characters of visible text on
 * desktop, all of it the footer.
 *
 * The layouts themselves are self-contained phone designs with their own
 * title bar, so the fix is to stop hiding them on desktop and give them the
 * app header plus a readable column.
 *
 * Header takes a required `onSignInClick` and therefore needs an AuthModal to
 * open, which is why this exists instead of a bare `<Header />`: three pages
 * would otherwise each carry the same piece of modal state.
 *
 * The desktop header only, deliberately: the phone layouts draw their own bar,
 * and a second sticky header would collide with it. Pages that are the same
 * responsive design at every width (no phone bar of their own) pass
 * `mobileTopBar` for the app bar instead (components/MobileTopBar).
 *
 * `checkout` keeps a buyer on the order: the header drops what leads a guest
 * to a sign-in wall (favourites), and phones get the bar with the brand,
 * language and theme only — no search or account to wander off to.
 */
export default function AppChrome({ children, mobileTopBar = false, checkout = false }: { children: ReactNode; mobileTopBar?: boolean; checkout?: boolean }) {
  const [authOpen, setAuthOpen] = useState(false);

  return (
    <>
      {/* `md:contents`, not `md:block`. Header is `sticky top-0`, and sticky
          only holds while its CONTAINING BLOCK is on screen — a wrapper that
          is merely header-height unsticks it immediately, so the header
          scrolled away here while staying pinned everywhere else in the app.
          `display: contents` removes this box on desktop so the header's
          containing block is the page again; `hidden` still takes it out on
          mobile, where the page draws its own bar. */}
      <div className="hidden md:contents">
        <Header onSignInClick={() => setAuthOpen(true)} checkout={checkout} />
      </div>
      {/* Pages with no bar of their own on phones (the hub, categories, SDS) take the app bar. */}
      {(mobileTopBar || checkout) && <MobileTopBar minimal={checkout} />}
      {children}
      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />
    </>
  );
}

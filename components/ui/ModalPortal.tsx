"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

const subscribe = () => () => undefined;

/**
 * Renders a modal / drawer straight into <body>.
 *
 * A `position: fixed` overlay only stacks by its z-index when no ancestor
 * creates a stacking context (transform, filter, backdrop-filter, a
 * positioned parent with z-index, a framer-motion wrapper …). Rendered in
 * place, a modal can end up under the phone's bottom dock
 * (components/MobileBottomNav, `z-[100]`) whatever its own z-index says —
 * which is how the profile editor's Save button got buried. In <body>, the
 * z-index is compared with the dock's directly, so every overlay that must
 * cover the dock uses z-[105] or higher.
 *
 * Nothing renders on the server or in the first client pass (the server
 * snapshot is false), so hydration never sees a node the server didn't send.
 */
export default function ModalPortal({ children }: { children: ReactNode }) {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  return mounted ? createPortal(children, document.body) : null;
}

import { notFound } from "next/navigation";
import { localizedMetadata } from "@/lib/pageMetadata";

/**
 * Any address no other route answers. Without it Next serves its own
 * unstyled English 404 — app/[locale]/not-found.tsx only renders when
 * something under [locale] calls notFound().
 */
export const generateMetadata = localizedMetadata("Meta.notFoundTitle", { noindex: true });

export default function UnknownRoute() {
  notFound();
}

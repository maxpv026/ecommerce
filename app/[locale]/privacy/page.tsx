import { permanentRedirect } from "next/navigation";

type Props = { params: Promise<{ locale: string }> };

/** /privacy → /legal/privacy (next to /legal/terms and /legal/impressum), in the same language. */
export default async function PrivacyRedirect({ params }: Props) {
  const { locale } = await params;
  permanentRedirect(`/${locale}/legal/privacy`);
}

import { redirect } from "@/i18n/navigation";

/**
 * Retired: the page advertised certifications (AHRI-700, ISO 9001, a CoA with
 * every cylinder) nothing on file backs. Old links land on the SDS library.
 */
export default async function CertificationsRoute({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  redirect({ href: "/compliance/sds", locale });
}

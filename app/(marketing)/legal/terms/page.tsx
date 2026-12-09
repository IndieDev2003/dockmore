import type { Metadata } from "next";
import { TermsContent } from "@/components/marketing/legal-pages";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Terms of Service",
  description:
    "DockMore Terms of Service covering BYOS responsibilities, subscriptions, billing, cancellation, and service availability.",
  path: "/terms",
});

export default function LegalTermsPage() {
  return <TermsContent path="/terms" />;
}

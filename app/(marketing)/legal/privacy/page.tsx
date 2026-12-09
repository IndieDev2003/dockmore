import type { Metadata } from "next";
import { PrivacyContent } from "@/components/marketing/legal-pages";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Privacy Policy",
  description:
    "How DockMore protects encrypted storage credentials, handles file metadata and temporary transfer streams, and respects customer data ownership.",
  path: "/privacy",
});

export default function LegalPrivacyPage() {
  return <PrivacyContent path="/privacy" />;
}

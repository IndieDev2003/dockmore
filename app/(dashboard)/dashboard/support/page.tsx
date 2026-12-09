import type { Metadata } from "next";
import { CustomerSupportView } from "@/components/support/customer-support-view";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Support",
  description: "Create and manage workspace support tickets.",
  path: "/dashboard/support",
  noIndex: true,
});

export default function DashboardSupportPage() {
  return <CustomerSupportView />;
}

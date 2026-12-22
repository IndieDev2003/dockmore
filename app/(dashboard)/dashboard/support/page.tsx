import type { Metadata } from "next";
import { Suspense } from "react";
import {
  CustomerSupportView,
  type TicketSummary,
} from "@/components/support/customer-support-view";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageTenantContext } from "@/lib/authorization/tenant";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { toClientJson } from "@/lib/serialization";
import { listWorkspaceTickets } from "@/modules/support/support.service";

export const metadata: Metadata = buildPageMetadata({
  title: "Support",
  description: "Create and manage workspace support tickets.",
  path: "/dashboard/support",
  noIndex: true,
});

async function SupportContent() {
  const ctx = await requirePageTenantContext();
  const tickets = await listWorkspaceTickets(ctx.workspaceId);
  return <CustomerSupportView initialTickets={toClientJson<TicketSummary[]>(tickets)} />;
}

export default function DashboardSupportPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
      <SupportContent />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  type UsageHistoryRecord,
  type UsageSummaryResponse,
  UsageView,
} from "@/components/usage/usage-view";
import { requirePageTenantContext } from "@/lib/authorization/tenant";
import { toClientJson } from "@/lib/serialization";
import { getWorkspaceUsageHistory, getWorkspaceUsageSummary } from "@/modules/usage/usage.service";

export const metadata: Metadata = {
  title: "Usage & Quotas",
};

async function UsageContent() {
  const ctx = await requirePageTenantContext();
  const [summary, history] = await Promise.all([
    getWorkspaceUsageSummary(ctx.workspaceId),
    getWorkspaceUsageHistory(ctx.workspaceId, 50),
  ]);
  return (
    <UsageView
      initialSummary={toClientJson<UsageSummaryResponse>(summary)}
      initialHistory={toClientJson<UsageHistoryRecord[]>(history)}
    />
  );
}

export default function UsagePage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
      <UsageContent />
    </Suspense>
  );
}

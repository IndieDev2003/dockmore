import type { Metadata } from "next";
import { Suspense } from "react";
import { type DashboardResponse, DashboardView } from "@/components/dashboard/dashboard-view";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageTenantContext } from "@/lib/authorization/tenant";
import { toClientJson } from "@/lib/serialization";
import { getDashboardSummary } from "@/modules/dashboard/dashboard.service";

export const metadata: Metadata = {
  title: "Dashboard",
};

function DashboardFallback() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Skeleton className="h-8 w-44" />
        <Skeleton className="h-9 w-36" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {["accounts", "files", "active", "history"].map((key) => (
          <Skeleton key={key} className="h-28 w-full rounded-xl" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-72 w-full rounded-xl" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    </div>
  );
}

async function DashboardContent() {
  const ctx = await requirePageTenantContext();
  const summary = await getDashboardSummary(ctx.user.id, ctx.workspaceId);
  return <DashboardView initialData={toClientJson<DashboardResponse>(summary)} />;
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardFallback />}>
      <DashboardContent />
    </Suspense>
  );
}

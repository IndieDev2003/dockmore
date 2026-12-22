import type { Metadata } from "next";
import { Suspense } from "react";
import { type RecentItem, RecentView } from "@/components/recent/recent-view";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageTenantContext } from "@/lib/authorization/tenant";
import { toClientJson } from "@/lib/serialization";
import { listRecentFiles } from "@/modules/recent/recent.service";

export const metadata: Metadata = {
  title: "Recent",
};

async function RecentContent() {
  const ctx = await requirePageTenantContext();
  const items = await listRecentFiles(ctx.workspaceId, 50);
  return <RecentView items={toClientJson<RecentItem[]>(items)} />;
}

export default function RecentPage() {
  return (
    <Suspense fallback={<Skeleton className="h-72 w-full rounded-xl" />}>
      <RecentContent />
    </Suspense>
  );
}

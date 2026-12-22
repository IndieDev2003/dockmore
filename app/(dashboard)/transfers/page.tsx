import type { Metadata } from "next";
import { Suspense } from "react";
import { type TransferItem, TransfersView } from "@/components/transfers/transfers-view";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageTenantContext } from "@/lib/authorization/tenant";
import { toClientJson } from "@/lib/serialization";
import { listUserTransfers } from "@/modules/transfers/transfer.service";

export const metadata: Metadata = {
  title: "Transfers",
};

async function TransfersContent() {
  const ctx = await requirePageTenantContext();
  const result = await listUserTransfers({
    workspaceId: ctx.workspaceId,
    page: 1,
    pageSize: 50,
  });
  return (
    <TransfersView
      initialData={toClientJson<{ transfers: TransferItem[]; total: number }>(result)}
    />
  );
}

export default function TransfersPage() {
  return (
    <Suspense fallback={<Skeleton className="h-72 w-full rounded-xl" />}>
      <TransfersContent />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import {
  type ConnectionItem,
  ConnectionsView,
  type ProviderCatalogItem,
} from "@/components/connections/connections-view";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageTenantContext } from "@/lib/authorization/tenant";
import { toClientJson } from "@/lib/serialization";
import { listUserConnections } from "@/modules/connections/connection.service";
import { getProviderCatalog } from "@/providers/registry";

export const metadata: Metadata = {
  title: "Connections",
};

async function ConnectionsContent() {
  const ctx = await requirePageTenantContext();
  const [connections, providers] = await Promise.all([
    listUserConnections(ctx.workspaceId),
    Promise.resolve(getProviderCatalog()),
  ]);
  return (
    <ConnectionsView
      initialConnections={toClientJson<ConnectionItem[]>(connections)}
      initialProviders={toClientJson<ProviderCatalogItem[]>(providers)}
    />
  );
}

export default function ConnectionsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
      <ConnectionsContent />
    </Suspense>
  );
}

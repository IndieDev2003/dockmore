import { type ReactNode, Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import type { AdminCapability } from "@/lib/authorization/admin-rbac";
import { requireAdminPageContext } from "@/lib/authorization/tenant";

async function CapabilityGuard({
  capability,
  children,
}: {
  capability: AdminCapability;
  children: ReactNode;
}) {
  await requireAdminPageContext(capability);
  return <>{children}</>;
}

export function AdminCapabilityGate({
  capability,
  children,
}: {
  capability: AdminCapability;
  children: ReactNode;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
      <CapabilityGuard capability={capability}>{children}</CapabilityGuard>
    </Suspense>
  );
}

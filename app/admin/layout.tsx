import { type ReactNode, Suspense } from "react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAdminPageContext } from "@/lib/authorization/tenant";
import { getUserEntitlements } from "@/modules/entitlements/entitlement.service";

async function AdminAuthBoundary({ children }: { children: ReactNode }) {
  const ctx = await requireAdminPageContext();
  const entitlements = await getUserEntitlements(ctx.workspaceId);

  return (
    <DashboardShell
      user={{
        id: ctx.user.id,
        name: ctx.user.name,
        email: ctx.user.email,
        role: ctx.profile.role,
        workspaceName: ctx.workspace.name,
        planCode: entitlements.subscription.effectivePlanCode,
      }}
    >
      {children}
    </DashboardShell>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<Skeleton className="m-6 h-96 w-full rounded-xl" />}>
      <AdminAuthBoundary>{children}</AdminAuthBoundary>
    </Suspense>
  );
}

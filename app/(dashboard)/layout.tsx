import type { Metadata } from "next";
import { type ReactNode, Suspense } from "react";
import { DashboardShell, type InitialNotificationsData } from "@/components/layout/dashboard-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageTenantContext } from "@/lib/authorization/tenant";
import { toClientJson } from "@/lib/serialization";
import { listUserConnections } from "@/modules/connections/connection.service";
import { getUserEntitlements } from "@/modules/entitlements/entitlement.service";
import { listWorkspaceNotifications } from "@/modules/notifications/notification.service";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

function DashboardShellFallback() {
  return (
    <div className="flex min-h-screen bg-background">
      <div className="hidden w-60 shrink-0 border-r p-4 md:block">
        <Skeleton className="mb-6 h-8 w-32" />
        <div className="space-y-2">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
        </div>
      </div>
      <div className="flex-1 space-y-4 p-6">
        <Skeleton className="h-10 w-72" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      </div>
    </div>
  );
}

async function AuthenticatedDashboardBoundary({ children }: { children: ReactNode }) {
  const ctx = await requirePageTenantContext();
  const [entitlements, connections, notifications] = await Promise.all([
    getUserEntitlements(ctx.workspaceId),
    listUserConnections(ctx.workspaceId),
    listWorkspaceNotifications(ctx.workspaceId),
  ]);

  return (
    <DashboardShell
      user={{
        id: ctx.user.id,
        name: ctx.user.name,
        email: ctx.user.email,
        image: ctx.user.image ?? null,
        role: ctx.profile.role,
        workspaceName: ctx.workspace.name,
        planCode: entitlements.subscription.effectivePlanCode,
      }}
      initialConnections={toClientJson(connections)}
      initialNotifications={toClientJson<InitialNotificationsData>(notifications)}
    >
      {children}
    </DashboardShell>
  );
}

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<DashboardShellFallback />}>
      <AuthenticatedDashboardBoundary>{children}</AuthenticatedDashboardBoundary>
    </Suspense>
  );
}

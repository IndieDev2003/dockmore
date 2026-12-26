"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  Folder,
  HardDrive,
  Plus,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api/client";
import { formatBytes, formatRelativeDate, getProviderLabel } from "@/lib/utils/format";
import { computeR2RemainingStorage } from "@/lib/utils/r2-storage";

export interface DashboardResponse {
  stats: {
    totalConnections: number;
    activeConnections: number;
    unhealthyConnections: number;
    totalIndexedFiles: number;
    totalIndexedBytes: number;
    activeTransfers: number;
    completedTransfers: number;
    failedTransfers: number;
    lastSyncedAt: string | null;
  };
  onboardingCompleted: boolean;
  unreadNotifications: number;
  usageSummary: {
    plan: {
      code: string;
      name: string;
      status: string;
      inGracePeriod: boolean;
    };
    periodEnd: string;
    dockmoreUsage: Array<{
      metric: string;
      used: number;
      limit: number;
      percent: number;
    }>;
  };
  providerBreakdown: Array<{
    connection: {
      id: string;
      name: string;
      provider: string;
      status: string;
      providerConfig?: {
        preset?: string;
        bucket?: string;
        email?: string;
        storageBudgetBytes?: number;
      };
      lastSyncedAt?: string;
      lastVerifiedAt?: string;
      lastError?: string;
    };
    indexedFileCount: number;
    indexedBytes: number;
    quota: {
      available: boolean;
      usedBytes?: number;
      totalBytes?: number;
      freeBytes?: number;
    };
  }>;
  recentFiles: Array<{
    id: string;
    connectionId: string;
    connectionName: string;
    provider: string;
    providerPreset?: string;
    providerFileId: string;
    name: string;
    isFolder: boolean;
    size?: number;
    action: string;
    accessedAt: string;
  }>;
  recentActivity: Array<{
    id: string;
    action: string;
    resourceType: string;
    resourceName?: string;
    status: "success" | "failure";
    createdAt: string;
  }>;
}

export function DashboardView({ initialData }: { initialData?: DashboardResponse }) {
  const queryClient = useQueryClient();

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => apiFetch<DashboardResponse>("/api/v1/dashboard"),
    initialData,
  });

  const dismissOnboardingMutation = useMutation({
    mutationFn: () => apiFetch("/api/v1/onboarding/complete", { method: "POST" }),
    onSuccess: () => {
      toast.success("Onboarding checklist completed");
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  if (isLoading) {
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

  if (isError || !data) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="size-5" />
            Unable to load dashboard
          </CardTitle>
          <CardDescription>
            {error instanceof Error ? error.message : "An unexpected error occurred."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => refetch()}>
            <RefreshCw className="size-4" />
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  const {
    stats,
    onboardingCompleted,
    usageSummary,
    providerBreakdown,
    recentFiles,
    recentActivity,
  } = data;

  const connUsage = usageSummary.dockmoreUsage.find((u) => u.metric === "connections");
  const transferUsage = usageSummary.dockmoreUsage.find((u) => u.metric === "transfer_jobs");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Overview of your connected cloud storage, subscription allowances, and transfers.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`size-4 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button size="sm" render={<Link href="/connections" />}>
            <Plus className="size-4" />
            Add Storage
          </Button>
        </div>
      </div>

      {/* Onboarding card */}
      {!onboardingCompleted && (
        <Card className="border-primary/40 bg-primary/5">
          <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="size-4 text-primary" />
                Welcome to DockMore (Bring Your Own Storage)
              </CardTitle>
              <CardDescription className="mt-1">
                Your personal workspace is active on the Free plan. DockMore never hosts or sells
                storage capacity — connect your own R2, S3, or Google Drive accounts to manage
                everything here.
              </CardDescription>
            </div>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => dismissOnboardingMutation.mutate()}
              disabled={dismissOnboardingMutation.isPending}
            >
              Dismiss
            </Button>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-2 pt-0">
            <Button size="xs" render={<Link href="/connections" />}>
              1. Connect your first storage
            </Button>
            <Button variant="outline" size="xs" render={<Link href="/explorer" />}>
              2. Open Unified Explorer
            </Button>
            <Button variant="outline" size="xs" render={<Link href="/usage" />}>
              3. Review plan allowances
            </Button>
          </CardContent>
        </Card>
      )}

      {/* KPI cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Connected Accounts</span>
              <HardDrive className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-2xl">{stats.totalConnections}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {stats.activeConnections} healthy
            {stats.unhealthyConnections > 0
              ? ` · ${stats.unhealthyConnections} need attention`
              : ""}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Indexed Files</span>
              <FileText className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-2xl">{stats.totalIndexedFiles.toLocaleString()}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground" suppressHydrationWarning>
            {formatBytes(stats.totalIndexedBytes)} indexed · Last sync{" "}
            {stats.lastSyncedAt ? formatRelativeDate(stats.lastSyncedAt) : "never"}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Active Transfers</span>
              <ArrowLeftRight className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-2xl">{stats.activeTransfers}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            <Link href="/transfers" className="underline-offset-4 hover:underline">
              Monitor transfer queue
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Transfer History</span>
              <CheckCircle2 className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-2xl">{stats.completedTransfers}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {stats.completedTransfers} completed · {stats.failedTransfers} failed
          </CardContent>
        </Card>
      </div>

      {/* Subscription & Usage summary */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <CreditCard className="size-4" />
              Subscription &amp; Plan Usage ({usageSummary.plan.name})
            </CardTitle>
            <CardDescription>
              DockMore platform allowances reset monthly; external provider storage is billed by
              your cloud providers.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="xs" render={<Link href="/usage" />}>
              View Usage
            </Button>
            <Button size="xs" render={<Link href="/billing" />}>
              Manage Plan
            </Button>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          {connUsage && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-medium">Storage Connections</span>
                <span className="text-muted-foreground">
                  {connUsage.used} / {connUsage.limit}
                </span>
              </div>
              <Progress value={connUsage.percent} className="h-1.5" />
            </div>
          )}
          {transferUsage && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-medium">Monthly Transfer Jobs</span>
                <span className="text-muted-foreground">
                  {transferUsage.used} / {transferUsage.limit}
                </span>
              </div>
              <Progress value={transferUsage.percent} className="h-1.5" />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Provider breakdown & health */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Storage Connections &amp; Breakdown</CardTitle>
            <CardDescription>
              Live provider quotas are shown only when exposed by the storage provider.
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" render={<Link href="/connections" />}>
            Manage
          </Button>
        </CardHeader>
        <CardContent>
          {providerBreakdown.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-10 text-center">
              <HardDrive className="mb-3 size-8 text-muted-foreground" />
              <p className="text-sm font-medium">No storage providers connected yet</p>
              <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                Connect Cloudflare R2, Amazon S3, S3-compatible storage, or Google Drive to start
                managing your files.
              </p>
              <Button size="sm" className="mt-4" render={<Link href="/connections" />}>
                <Plus className="size-4" />
                Connect your first storage
              </Button>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {providerBreakdown.map(({ connection, indexedFileCount, indexedBytes, quota }) => {
                const quotaPct =
                  quota.available && quota.usedBytes !== undefined && quota.totalBytes
                    ? Math.min(100, Math.round((quota.usedBytes / quota.totalBytes) * 100))
                    : null;

                return (
                  <div
                    key={connection.id}
                    className="flex flex-col justify-between gap-3 rounded-lg border p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          href={`/explorer?connectionId=${encodeURIComponent(connection.id)}`}
                          className="truncate text-sm font-medium hover:underline"
                        >
                          {connection.name}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          {getProviderLabel(connection.provider, connection.providerConfig?.preset)}
                          {connection.providerConfig?.bucket
                            ? ` · ${connection.providerConfig.bucket}`
                            : connection.providerConfig?.email
                              ? ` · ${connection.providerConfig.email}`
                              : ""}
                        </p>
                      </div>
                      <Badge
                        variant={
                          connection.status === "active"
                            ? "secondary"
                            : connection.status === "expired" ||
                                connection.status === "reauthorization_required"
                              ? "outline"
                              : "destructive"
                        }
                      >
                        {connection.status}
                      </Badge>
                    </div>

                    {quota.available && quota.usedBytes !== undefined ? (
                      connection.provider === "cloudflare_r2" ? (
                        (() => {
                          const allowance = computeR2RemainingStorage({
                            usedBytes: quota.usedBytes,
                            customBudgetBytes: connection.providerConfig?.storageBudgetBytes,
                          });
                          return (
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-muted-foreground">
                                <span>
                                  {allowance.mode === "custom_budget"
                                    ? "Custom budget"
                                    : "R2 Free Tier (10 GB/mo)"}
                                </span>
                                <span>
                                  {formatBytes(allowance.usedBytes)} /{" "}
                                  {formatBytes(allowance.limitBytes)} ·{" "}
                                  <strong className="font-medium text-foreground">
                                    {allowance.overLimitBytes > 0
                                      ? `${formatBytes(allowance.overLimitBytes)} over`
                                      : `${formatBytes(allowance.remainingBytes)} remaining`}
                                  </strong>
                                </span>
                              </div>
                              <Progress value={allowance.percent} className="h-1.5" />
                              <p className="text-[11px] text-muted-foreground">
                                {allowance.mode === "custom_budget"
                                  ? "Custom budget · pay-as-you-go"
                                  : "R2 10 GB/mo Free Tier · pay-as-you-go beyond"}
                              </p>
                            </div>
                          );
                        })()
                      ) : (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <span>Provider storage usage</span>
                            <span>
                              {formatBytes(quota.usedBytes)}
                              {quota.totalBytes
                                ? ` / ${formatBytes(quota.totalBytes)} · ${formatBytes(Math.max(0, quota.totalBytes - quota.usedBytes))} remaining`
                                : ""}
                            </span>
                          </div>
                          {quotaPct !== null && <Progress value={quotaPct} className="h-1.5" />}
                        </div>
                      )
                    ) : (
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>Provider quota</span>
                        <span>Unavailable from provider</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between border-t pt-2.5 text-xs text-muted-foreground">
                      <span>
                        {indexedFileCount.toLocaleString()} indexed files (
                        {formatBytes(indexedBytes)})
                      </span>
                      <span suppressHydrationWarning>
                        Synced{" "}
                        {connection.lastSyncedAt
                          ? formatRelativeDate(connection.lastSyncedAt)
                          : "never"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Recent files + Recent activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Recent Files</CardTitle>
              <CardDescription>Recently viewed, downloaded, or uploaded items.</CardDescription>
            </div>
            <Button variant="ghost" size="sm" render={<Link href="/recent" />}>
              View all
            </Button>
          </CardHeader>
          <CardContent>
            {recentFiles.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No recent file activity yet.
              </p>
            ) : (
              <ul className="divide-y">
                {recentFiles.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      {item.isFolder ? (
                        <Folder className="size-4 shrink-0 text-amber-500" />
                      ) : (
                        <FileText className="size-4 shrink-0 text-muted-foreground" />
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{item.name}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {item.connectionName} · {item.action}
                        </p>
                      </div>
                    </div>
                    <span
                      className="shrink-0 text-xs text-muted-foreground"
                      suppressHydrationWarning
                    >
                      {formatRelativeDate(item.accessedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="size-4" />
              Recent Activity
            </CardTitle>
            <CardDescription>Audit trail of workspace operations in DockMore.</CardDescription>
          </CardHeader>
          <CardContent>
            {recentActivity.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No activity recorded yet.
              </p>
            ) : (
              <ul className="divide-y">
                {recentActivity.map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {entry.action}
                        {entry.resourceName ? ` · ${entry.resourceName}` : ""}
                      </p>
                      <p className="text-xs capitalize text-muted-foreground">
                        {entry.resourceType}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge variant={entry.status === "success" ? "secondary" : "destructive"}>
                        {entry.status}
                      </Badge>
                      <span
                        className="flex items-center gap-1 text-xs text-muted-foreground"
                        suppressHydrationWarning
                      >
                        <Clock className="size-3" />
                        {formatRelativeDate(entry.createdAt)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

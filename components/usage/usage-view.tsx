"use client";

import { useQuery } from "@tanstack/react-query";
import { Activity, AlertTriangle, Database, HardDrive, Info, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { OAuthProviderIcon } from "@/components/auth/oauth-provider-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { apiFetch } from "@/lib/api/client";
import { formatBytes, formatDateTime } from "@/lib/utils/format";

export interface UsageSummaryResponse {
  plan: {
    code: string;
    name: string;
    status: string;
    inGracePeriod: boolean;
  };
  periodStart: string;
  periodEnd: string;
  dockmoreUsage: Array<{
    metric: string;
    used: number;
    limit: number;
    remaining: number;
    percent: number;
    resetsMonthly: boolean;
  }>;
  externalStorageNote: {
    connectedAccounts: number;
    disclaimer: string;
  };
}

export interface UsageHistoryRecord {
  id: string;
  metric: string;
  quantity: number;
  source: string;
  createdAt: string;
}

interface CloudflareStatusResponse {
  configured: boolean;
  connected: boolean;
  email?: string;
  accounts: Array<{ id: string; name: string }>;
}

interface CloudflareBucketsResponse {
  accountId: string;
  buckets: Array<{
    name: string;
    location?: string;
    storageClass?: string;
    usage?: {
      totalStorageBytes: number;
      totalObjectCount: number;
      payloadSizeBytes: number;
      infrequentAccessPayloadSizeBytes: number;
      uploadCount: number;
      asOf?: string;
    };
    usageError?: string;
  }>;
  summary: {
    bucketCount: number;
    totalStorageBytes: number;
    totalObjectCount: number;
    totalStandardBytes: number;
    totalInfrequentAccessBytes: number;
  };
}

const METRIC_LABELS: Record<string, string> = {
  connections: "Active Storage Connections",
  active_transfers: "Concurrent Active Transfers",
  transfer_jobs: "Monthly Cross-Cloud Transfer Jobs",
  transfer_bytes_processed: "Monthly Transfer Bytes Processed",
  file_operations: "Monthly File Operations",
  sync_executions: "Monthly Sync Executions",
  indexing_operations: "Monthly Indexed Items",
};

export function UsageView({
  initialSummary,
  initialHistory,
}: {
  initialSummary?: UsageSummaryResponse;
  initialHistory?: UsageHistoryRecord[];
}) {
  const [selectedCfAccountId, setSelectedCfAccountId] = useState("");

  const usageQuery = useQuery({
    queryKey: ["usage-summary"],
    queryFn: () => apiFetch<UsageSummaryResponse>("/api/v1/usage"),
    initialData: initialSummary,
  });

  const historyQuery = useQuery({
    queryKey: ["usage-history"],
    queryFn: () => apiFetch<{ history: UsageHistoryRecord[] }>("/api/v1/usage/history"),
    initialData: initialHistory ? { history: initialHistory } : undefined,
  });

  const cfStatusQuery = useQuery({
    queryKey: ["cloudflare-status"],
    queryFn: () => apiFetch<CloudflareStatusResponse>("/api/v1/cloudflare/status"),
  });

  const cfAccounts = cfStatusQuery.data?.accounts ?? [];

  useEffect(() => {
    if (cfAccounts.length > 0 && !cfAccounts.some((a) => a.id === selectedCfAccountId)) {
      setSelectedCfAccountId(cfAccounts[0].id);
    }
  }, [cfAccounts, selectedCfAccountId]);

  const activeCfAccountId = selectedCfAccountId || cfAccounts[0]?.id || "";

  const cfBucketsQuery = useQuery({
    queryKey: ["cloudflare-r2-buckets", activeCfAccountId],
    enabled: Boolean(cfStatusQuery.data?.connected && activeCfAccountId),
    queryFn: () =>
      apiFetch<CloudflareBucketsResponse>(
        `/api/v1/cloudflare/buckets?accountId=${encodeURIComponent(activeCfAccountId)}&includeUsage=true`,
      ),
  });

  if (usageQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-44" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (usageQuery.isError || !usageQuery.data) {
    return (
      <Card>
        <CardContent className="flex items-center justify-between py-6 text-sm text-destructive">
          <span className="flex items-center gap-2">
            <AlertTriangle className="size-4" />
            Failed to load usage metrics.
          </span>
          <Button variant="outline" size="sm" onClick={() => usageQuery.refetch()}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  const { plan, periodStart, periodEnd, dockmoreUsage, externalStorageNote } = usageQuery.data;
  const history = historyQuery.data?.history ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Usage &amp; Quotas</h1>
          <p className="text-sm text-muted-foreground">
            Current billing window: {periodStart.slice(0, 10)} to {periodEnd.slice(0, 10)} (UTC)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => usageQuery.refetch()}>
            <RefreshCw className="size-4" />
            Refresh
          </Button>
          <Button size="sm" render={<Link href="/billing" />}>
            Plan: {plan.name}
          </Button>
        </div>
      </div>

      {/* External storage vs DockMore distinction */}
      <Card className="border-border/80 bg-muted/30">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <HardDrive className="size-4" />
            External Storage Providers vs DockMore Processing
          </CardTitle>
        </CardHeader>
        <CardContent className="flex items-start gap-2 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>
            {externalStorageNote.disclaimer} You currently have{" "}
            <strong>{externalStorageNote.connectedAccounts}</strong> connected external storage
            accounts.
          </span>
        </CardContent>
      </Card>

      {/* Usage meters */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Activity className="size-4" />
            DockMore Platform Allowances
          </CardTitle>
          <CardDescription>
            Enforced server-side according to your active {plan.name} subscription.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 md:grid-cols-2">
          {dockmoreUsage.map((item) => {
            const isBytes = item.metric === "transfer_bytes_processed";
            const usedLabel = isBytes ? formatBytes(item.used) : item.used.toLocaleString();
            const limitLabel = isBytes ? formatBytes(item.limit) : item.limit.toLocaleString();

            return (
              <div key={item.metric} className="space-y-2 rounded-lg border p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">
                    {METRIC_LABELS[item.metric] ?? item.metric}
                  </span>
                  <Badge variant={item.percent >= 90 ? "destructive" : "secondary"}>
                    {item.percent}%
                  </Badge>
                </div>
                <Progress value={item.percent} className="h-2" />
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>
                    {usedLabel} of {limitLabel} used
                  </span>
                  <span>
                    {item.resetsMonthly ? `Resets ${periodEnd.slice(0, 10)}` : "Concurrent cap"}
                  </span>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Cloudflare R2 Live Provider Usage */}
      {cfStatusQuery.data?.connected && cfAccounts.length > 0 && (
        <Card>
          <CardHeader className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <OAuthProviderIcon providerId="cloudflare" />
                Cloudflare R2 Storage Usage (Provider-Reported)
              </CardTitle>
              <CardDescription>
                Live storage and object counts reported by Cloudflare R2. Billed directly by
                Cloudflare, separate from DockMore platform allowances.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {cfAccounts.length > 1 && (
                <Select
                  value={activeCfAccountId}
                  onValueChange={(v) => setSelectedCfAccountId(v ?? "")}
                >
                  <SelectTrigger className="h-8 w-52 text-xs">
                    <SelectValue placeholder="Cloudflare account" />
                  </SelectTrigger>
                  <SelectContent>
                    {cfAccounts.map((acc) => (
                      <SelectItem key={acc.id} value={acc.id}>
                        {acc.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => cfBucketsQuery.refetch()}
                disabled={cfBucketsQuery.isFetching}
              >
                <RefreshCw
                  className={`size-3.5 ${cfBucketsQuery.isFetching ? "animate-spin" : ""}`}
                />
                Sync R2 Usage
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {cfBucketsQuery.isLoading ? (
              <Skeleton className="h-32 w-full rounded-lg" />
            ) : cfBucketsQuery.data ? (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border bg-muted/20 p-3">
                    <p className="text-xs text-muted-foreground">Total R2 Buckets</p>
                    <p className="mt-1 text-lg font-semibold">
                      {cfBucketsQuery.data.summary.bucketCount}
                    </p>
                  </div>
                  <div className="rounded-lg border bg-muted/20 p-3">
                    <p className="text-xs text-muted-foreground">Total Storage Used</p>
                    <p className="mt-1 text-lg font-semibold">
                      {formatBytes(cfBucketsQuery.data.summary.totalStorageBytes)}
                    </p>
                  </div>
                  <div className="rounded-lg border bg-muted/20 p-3">
                    <p className="text-xs text-muted-foreground">Total Objects</p>
                    <p className="mt-1 text-lg font-semibold">
                      {cfBucketsQuery.data.summary.totalObjectCount.toLocaleString()}
                    </p>
                  </div>
                </div>

                {cfBucketsQuery.data.buckets.length === 0 ? (
                  <div className="flex flex-col items-center rounded-lg border border-dashed py-6 text-center text-xs text-muted-foreground">
                    <Database className="mb-1.5 size-6" />
                    No R2 buckets found in this Cloudflare account.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Bucket</TableHead>
                          <TableHead>Class</TableHead>
                          <TableHead>Location</TableHead>
                          <TableHead>Storage Used</TableHead>
                          <TableHead>Objects</TableHead>
                          <TableHead>Active Uploads</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {cfBucketsQuery.data.buckets.map((bucket) => (
                          <TableRow key={bucket.name}>
                            <TableCell className="text-xs font-medium">{bucket.name}</TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {bucket.storageClass ?? "Standard"}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {bucket.location ? bucket.location.toUpperCase() : "Auto"}
                            </TableCell>
                            <TableCell className="text-xs">
                              {bucket.usage
                                ? formatBytes(bucket.usage.totalStorageBytes)
                                : (bucket.usageError ?? "—")}
                            </TableCell>
                            <TableCell className="text-xs">
                              {bucket.usage ? bucket.usage.totalObjectCount.toLocaleString() : "—"}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {bucket.usage ? bucket.usage.uploadCount.toLocaleString() : "—"}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </>
            ) : null}
          </CardContent>
        </Card>
      )}

      {/* Usage history */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent Usage Events</CardTitle>
          <CardDescription>Idempotent usage metering log for your workspace.</CardDescription>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No usage events recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Metric</TableHead>
                    <TableHead>Quantity</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead>Recorded</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell className="text-xs font-medium">
                        {METRIC_LABELS[entry.metric] ?? entry.metric}
                      </TableCell>
                      <TableCell className="text-xs">
                        {entry.metric === "transfer_bytes_processed"
                          ? formatBytes(entry.quantity)
                          : entry.quantity.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {entry.source}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground" suppressHydrationWarning>
                        {formatDateTime(entry.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

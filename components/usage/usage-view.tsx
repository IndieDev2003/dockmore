"use client";

import { useQuery } from "@tanstack/react-query";
import { Activity, AlertTriangle, HardDrive, Info, RefreshCw } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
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

interface UsageSummaryResponse {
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

interface UsageHistoryRecord {
  id: string;
  metric: string;
  quantity: number;
  source: string;
  createdAt: string;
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

export function UsageView() {
  const usageQuery = useQuery({
    queryKey: ["usage-summary"],
    queryFn: () => apiFetch<UsageSummaryResponse>("/api/v1/usage"),
  });

  const historyQuery = useQuery({
    queryKey: ["usage-history"],
    queryFn: () => apiFetch<{ history: UsageHistoryRecord[] }>("/api/v1/usage/history"),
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
                    <TableCell className="text-xs text-muted-foreground">{entry.source}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateTime(entry.createdAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Bot,
  CreditCard,
  FileText,
  HardDrive,
  LifeBuoy,
  RefreshCw,
  ShieldAlert,
  Users,
} from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api/client";

export interface AdminOverview {
  periodLabel: string;
  users: { total: number; active: number; suspended: number; newRegistrations30d: number };
  workspaces: { total: number; suspended: number };
  connections: { total: number; errors: number; byProvider: Record<string, number> };
  subscriptionsByPlan: Record<string, number>;
  payments: Record<string, { count: number; totalAmount: number }>;
  transfersByStatus: Record<string, number>;
  support: { openTickets: number };
  blogs: { published: number; draftsAndPending: number };
  ai: { generations30d: number };
  systemHealth: { database: string; redisConfigured: boolean };
}

interface AdminMonitoringSnapshot {
  database: { status: string; latencyMs: number };
  redis: { status: string; latencyMs: number | null };
  queues: {
    name: string;
    waiting: number;
    active: number;
    completed: number;
    failed: number;
    delayed: number;
    paused: boolean;
  }[];
  memory: { rssMb: number; heapUsedMb: number };
  uptimeSeconds: number;
  incidents: { failedTransfers: number; failedWebhooks: number };
}

export function AdminDashboardView({ initialOverview }: { initialOverview?: AdminOverview }) {
  const overviewQuery = useQuery({
    queryKey: ["admin-overview"],
    queryFn: () => apiFetch<AdminOverview>("/api/v1/admin/overview"),
    initialData: initialOverview,
  });

  const monitoringQuery = useQuery({
    queryKey: ["admin-monitoring"],
    queryFn: () => apiFetch<AdminMonitoringSnapshot>("/api/v1/admin/monitoring"),
  });

  if (overviewQuery.isLoading) {
    return <Skeleton className="h-96 w-full rounded-xl" />;
  }

  if (overviewQuery.isError || !overviewQuery.data) {
    return (
      <Card>
        <CardContent className="flex items-center justify-between py-8 text-sm text-destructive">
          <span className="flex items-center gap-2">
            <AlertTriangle className="size-4" />
            Unable to load Admin Overview.
          </span>
          <Button variant="outline" size="sm" onClick={() => overviewQuery.refetch()}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  const ov = overviewQuery.data;
  const paidCount = (ov.subscriptionsByPlan.pro ?? 0) + (ov.subscriptionsByPlan.power ?? 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <ShieldAlert className="size-5 text-primary" />
            Platform Overview
          </h1>
          <p className="text-sm text-muted-foreground">
            {ov.periodLabel}. Customer storage credentials and private files are never exposed in
            admin metrics.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            void overviewQuery.refetch();
            void monitoringQuery.refetch();
          }}
        >
          <RefreshCw className="size-4" />
          Refresh
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Users &amp; Workspaces</span>
              <Users className="size-4" />
            </CardDescription>
            <CardTitle className="text-2xl">{ov.users.total}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {ov.users.active} active · {ov.users.newRegistrations30d} new (30d) ·{" "}
            {ov.workspaces.suspended} suspended
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Subscriptions &amp; Payments</span>
              <CreditCard className="size-4" />
            </CardDescription>
            <CardTitle className="text-2xl">{paidCount} Paid</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Free: {ov.subscriptionsByPlan.free ?? 0} · Pro: {ov.subscriptionsByPlan.pro ?? 0} ·
            Power: {ov.subscriptionsByPlan.power ?? 0}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Storage &amp; Transfers</span>
              <HardDrive className="size-4" />
            </CardDescription>
            <CardTitle className="text-2xl">{ov.connections.total} Connections</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Errors: {ov.connections.errors} · Queued/Running transfers:{" "}
            {(ov.transfersByStatus.queued ?? 0) + (ov.transfersByStatus.transferring ?? 0)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Support &amp; Content</span>
              <LifeBuoy className="size-4" />
            </CardDescription>
            <CardTitle className="text-2xl">{ov.support.openTickets} Open Tickets</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Blogs: {ov.blogs.published} published / {ov.blogs.draftsAndPending} draft · AI (30d):{" "}
            {ov.ai.generations30d}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="size-4" />
              Infrastructure Health
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">MongoDB</span>
              <Badge
                variant={ov.systemHealth.database === "connected" ? "secondary" : "destructive"}
              >
                {ov.systemHealth.database}
              </Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Redis / BullMQ</span>
              <Badge
                variant={
                  monitoringQuery.data?.redis.status === "ok"
                    ? "secondary"
                    : ov.systemHealth.redisConfigured
                      ? "destructive"
                      : "outline"
                }
              >
                {monitoringQuery.data?.redis.status ??
                  (ov.systemHealth.redisConfigured ? "configured" : "not configured")}
                {monitoringQuery.data?.redis.latencyMs !== null &&
                monitoringQuery.data?.redis.latencyMs !== undefined
                  ? ` (${monitoringQuery.data.redis.latencyMs}ms)`
                  : ""}
              </Badge>
            </div>
            {monitoringQuery.data && (
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">App Memory / Uptime</span>
                <span className="text-xs">
                  {monitoringQuery.data.memory.heapUsedMb}MB heap ·{" "}
                  {monitoringQuery.data.uptimeSeconds}s
                </span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Failed / Refunded Payments</span>
              <span className="text-xs">
                {ov.payments.failed?.count ?? 0} failed · {ov.payments.refunded?.count ?? 0}{" "}
                refunded
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <FileText className="size-4" />
              Editorial &amp; AI Studio
            </CardTitle>
            <CardDescription>Human review required before any blog publication.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" render={<Link href="/admin/blogs" />}>
              Manage Blogs
            </Button>
            <Button size="sm" variant="outline" render={<Link href="/admin/ai" />}>
              <Bot className="size-3.5" />
              AI Studio
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <ArrowLeftRight className="size-4" />
              Operations &amp; Support
            </CardTitle>
            <CardDescription>Review queues, billing events, and support requests.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" render={<Link href="/admin/support" />}>
              Support Queue
            </Button>
            <Button size="sm" variant="outline" render={<Link href="/admin/payments" />}>
              Payments
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

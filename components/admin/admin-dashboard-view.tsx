"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  Ban,
  CheckCircle2,
  CreditCard,
  HardDrive,
  RefreshCw,
  ShieldAlert,
  Users,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { PlanDefinition } from "@/config/plans";
import { apiFetch } from "@/lib/api/client";
import { formatDateTime } from "@/lib/utils/format";

interface AdminOverview {
  users: { total: number; suspended: number };
  workspaces: { total: number; suspended: number };
  connections: { total: number; byProvider: Record<string, number> };
  subscriptionsByPlan: Record<string, number>;
  payments: Record<string, { count: number; totalAmount: number }>;
  transfersByStatus: Record<string, number>;
  systemHealth: { database: string; redisConfigured: boolean };
}

interface AdminWorkspaceItem {
  id: string;
  name: string;
  slug: string;
  status: "active" | "suspended";
  ownerId: string;
  ownerRole: string;
  accountStatus: string;
  planCode: string;
  subscriptionStatus: string;
  connectionCount: number;
  createdAt: string;
}

interface AdminAuditLogItem {
  id: string;
  userId: string;
  workspaceId: string | null;
  action: string;
  resourceType: string;
  resourceName: string | null;
  status: string;
  createdAt: string;
}

export function AdminDashboardView() {
  const queryClient = useQueryClient();
  const [editingPlan, setEditingPlan] = useState<PlanDefinition | null>(null);

  const overviewQuery = useQuery({
    queryKey: ["admin-overview"],
    queryFn: () => apiFetch<AdminOverview>("/api/v1/admin/overview"),
  });

  const workspacesQuery = useQuery({
    queryKey: ["admin-workspaces"],
    queryFn: () =>
      apiFetch<{ workspaces: AdminWorkspaceItem[]; total: number }>("/api/v1/admin/workspaces"),
  });

  const plansQuery = useQuery({
    queryKey: ["admin-plans"],
    queryFn: () => apiFetch<{ plans: PlanDefinition[] }>("/api/v1/admin/plans"),
  });

  const auditQuery = useQuery({
    queryKey: ["admin-audit-logs"],
    queryFn: () => apiFetch<{ logs: AdminAuditLogItem[] }>("/api/v1/admin/audit-logs"),
  });

  const toggleWorkspaceMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "active" | "suspended" }) =>
      apiFetch(`/api/v1/admin/workspaces/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      toast.success("Workspace status updated");
      void queryClient.invalidateQueries({ queryKey: ["admin-workspaces"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-overview"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Update failed"),
  });

  const savePlanMutation = useMutation({
    mutationFn: (plan: PlanDefinition) =>
      apiFetch(`/api/v1/admin/plans/${plan.code}`, {
        method: "PATCH",
        body: JSON.stringify({
          monthlyPrice: plan.monthlyPrice,
          yearlyPrice: plan.yearlyPrice,
          limits: {
            maxConnections: plan.limits.maxConnections,
            monthlyTransferJobs: plan.limits.monthlyTransferJobs,
            maxFileOperations: plan.limits.maxFileOperations,
          },
        }),
      }),
    onSuccess: () => {
      toast.success("Plan configuration saved");
      setEditingPlan(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-plans"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Save failed"),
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
            Unable to load Admin Console.
          </span>
          <Button variant="outline" size="sm" onClick={() => overviewQuery.refetch()}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  const ov = overviewQuery.data;
  const workspaces = workspacesQuery.data?.workspaces ?? [];
  const plans = plansQuery.data?.plans ?? [];
  const logs = auditQuery.data?.logs ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <ShieldAlert className="size-5 text-primary" />
            DockMore Administration
          </h1>
          <p className="text-sm text-muted-foreground">
            Operational overview, workspace status controls, plan quotas, and audit logs. Private
            customer files and provider credentials are never accessible here.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            void overviewQuery.refetch();
            void workspacesQuery.refetch();
            void plansQuery.refetch();
            void auditQuery.refetch();
          }}
        >
          <RefreshCw className="size-4" />
          Refresh
        </Button>
      </div>

      {/* Overview KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Workspaces &amp; Users</span>
              <Users className="size-4" />
            </CardDescription>
            <CardTitle className="text-2xl">{ov.workspaces.total}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {ov.users.total} profiles · {ov.workspaces.suspended} suspended
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Storage Connections</span>
              <HardDrive className="size-4" />
            </CardDescription>
            <CardTitle className="text-2xl">{ov.connections.total}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            S3: {ov.connections.byProvider.s3 ?? 0} · Drive:{" "}
            {ov.connections.byProvider.google_drive ?? 0}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Subscriptions</span>
              <CreditCard className="size-4" />
            </CardDescription>
            <CardTitle className="text-2xl">
              {(ov.subscriptionsByPlan.pro ?? 0) + (ov.subscriptionsByPlan.power ?? 0)} Paid
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Free: {ov.subscriptionsByPlan.free ?? 0} · Pro: {ov.subscriptionsByPlan.pro ?? 0} ·
            Power: {ov.subscriptionsByPlan.power ?? 0}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>System Health</span>
              <Activity className="size-4" />
            </CardDescription>
            <CardTitle className="text-2xl capitalize">{ov.systemHealth.database}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Redis: {ov.systemHealth.redisConfigured ? "configured" : "not configured"} · Failed
            payments: {ov.payments.failed?.count ?? 0}
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="workspaces" className="space-y-4">
        <TabsList>
          <TabsTrigger value="workspaces">Workspaces ({workspaces.length})</TabsTrigger>
          <TabsTrigger value="plans">Plans &amp; Quotas</TabsTrigger>
          <TabsTrigger value="audit">Audit Logs</TabsTrigger>
        </TabsList>

        <TabsContent value="workspaces">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Workspace Management</CardTitle>
              <CardDescription>
                Suspend or reactivate workspaces for abuse/compliance without viewing private files.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Workspace</TableHead>
                    <TableHead>Plan</TableHead>
                    <TableHead>Connections</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {workspaces.map((ws) => (
                    <TableRow key={ws.id}>
                      <TableCell>
                        <p className="text-sm font-medium">{ws.name}</p>
                        <p className="text-xs text-muted-foreground">{ws.slug}</p>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="uppercase">
                          {ws.planCode} ({ws.subscriptionStatus})
                        </Badge>
                      </TableCell>
                      <TableCell>{ws.connectionCount}</TableCell>
                      <TableCell>
                        <Badge variant={ws.status === "active" ? "secondary" : "destructive"}>
                          {ws.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {ws.status === "active" ? (
                          <Button
                            variant="destructive"
                            size="xs"
                            disabled={toggleWorkspaceMutation.isPending || ws.ownerRole === "admin"}
                            onClick={() =>
                              toggleWorkspaceMutation.mutate({ id: ws.id, status: "suspended" })
                            }
                          >
                            <Ban className="size-3.5" />
                            Suspend
                          </Button>
                        ) : (
                          <Button
                            variant="outline"
                            size="xs"
                            disabled={toggleWorkspaceMutation.isPending}
                            onClick={() =>
                              toggleWorkspaceMutation.mutate({ id: ws.id, status: "active" })
                            }
                          >
                            <CheckCircle2 className="size-3.5" />
                            Reactivate
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="plans" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            {plans.map((p) => (
              <Card key={p.code}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base">{p.name}</CardTitle>
                    <Badge variant="outline">v{p.version}</Badge>
                  </div>
                  <CardDescription>
                    ${p.monthlyPrice}/mo · ${p.yearlyPrice}/yr
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-xs text-muted-foreground">
                  <p>Max connections: {p.limits.maxConnections}</p>
                  <p>Monthly transfers: {p.limits.monthlyTransferJobs.toLocaleString()}</p>
                  <p>Monthly file ops: {p.limits.maxFileOperations.toLocaleString()}</p>
                  <Button
                    variant="outline"
                    size="xs"
                    className="mt-2 w-full"
                    onClick={() => setEditingPlan(structuredClone(p))}
                  >
                    Edit Limits &amp; Pricing
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>

          {editingPlan && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Edit Plan: {editingPlan.name}</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2 md:grid-cols-5">
                <div className="space-y-1">
                  <Label>Monthly ($)</Label>
                  <Input
                    type="number"
                    value={editingPlan.monthlyPrice}
                    onChange={(e) =>
                      setEditingPlan({ ...editingPlan, monthlyPrice: Number(e.target.value) })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label>Yearly ($)</Label>
                  <Input
                    type="number"
                    value={editingPlan.yearlyPrice}
                    onChange={(e) =>
                      setEditingPlan({ ...editingPlan, yearlyPrice: Number(e.target.value) })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label>Max Connections</Label>
                  <Input
                    type="number"
                    value={editingPlan.limits.maxConnections}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        limits: { ...editingPlan.limits, maxConnections: Number(e.target.value) },
                      })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label>Monthly Transfers</Label>
                  <Input
                    type="number"
                    value={editingPlan.limits.monthlyTransferJobs}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        limits: {
                          ...editingPlan.limits,
                          monthlyTransferJobs: Number(e.target.value),
                        },
                      })
                    }
                  />
                </div>
                <div className="flex items-end gap-2">
                  <Button
                    size="sm"
                    onClick={() => savePlanMutation.mutate(editingPlan)}
                    disabled={savePlanMutation.isPending}
                  >
                    Save
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setEditingPlan(null)}>
                    Cancel
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="audit">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Recent Platform Audit Logs</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Action</TableHead>
                    <TableHead>Resource</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Timestamp</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logs.map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="text-xs font-medium">{log.action}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {log.resourceType}
                        {log.resourceName ? ` · ${log.resourceName}` : ""}
                      </TableCell>
                      <TableCell>
                        <Badge variant={log.status === "success" ? "secondary" : "destructive"}>
                          {log.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDateTime(log.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

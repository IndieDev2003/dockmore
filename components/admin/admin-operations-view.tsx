"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, HardDrive } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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

interface AdminConnectionRow {
  id: string;
  provider: string;
  name: string;
  status: string;
  authType: string;
  lastError: string | null;
  createdAt: string;
}

interface AdminTransferRow {
  id: string;
  operation: string;
  sourceFileName: string;
  status: string;
  verificationStatus: string;
  totalBytes: number;
  progress: number;
  partialCompletion: boolean;
  error: string | null;
  createdAt: string;
}

export function AdminConnectionsView() {
  const query = useQuery({
    queryKey: ["admin-connections"],
    queryFn: () => apiFetch<{ connections: AdminConnectionRow[] }>("/api/v1/admin/connections"),
  });

  const connections = query.data?.connections ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <HardDrive className="size-5 text-primary" />
          Storage Connections Monitor
        </h1>
        <p className="text-sm text-muted-foreground">
          Operational connection status only. Encrypted credentials and customer files are never
          accessible here.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Active &amp; Error Connections ({connections.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {query.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Provider</TableHead>
                  <TableHead>Auth</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Last Error</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {connections.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium">{c.name}</TableCell>
                    <TableCell className="uppercase text-xs">{c.provider}</TableCell>
                    <TableCell className="text-xs">{c.authType}</TableCell>
                    <TableCell>
                      <Badge variant={c.status === "active" ? "secondary" : "destructive"}>
                        {c.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-xs truncate text-xs text-muted-foreground">
                      {c.lastError ?? "—"}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateTime(c.createdAt)}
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

export function AdminTransfersView() {
  const query = useQuery({
    queryKey: ["admin-transfers"],
    queryFn: () => apiFetch<{ transfers: AdminTransferRow[] }>("/api/v1/admin/transfers"),
  });

  const monitoringQuery = useQuery({
    queryKey: ["admin-monitoring"],
    queryFn: () =>
      apiFetch<{
        redis: { status: string; latencyMs: number | null };
        queues: {
          name: string;
          waiting: number;
          active: number;
          failed: number;
          delayed: number;
          completed: number;
        }[];
      }>("/api/v1/admin/monitoring"),
  });

  const transfers = query.data?.transfers ?? [];
  const queues = monitoringQuery.data?.queues ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <ArrowLeftRight className="size-5 text-primary" />
          Transfer Queue Health
        </h1>
        <p className="text-sm text-muted-foreground">
          Monitor BullMQ queue depths, cross-provider transfer jobs, verification states, and failed
          jobs.
        </p>
      </div>

      {queues.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {queues.map((q) => (
            <Card key={q.name}>
              <CardHeader className="pb-2">
                <CardDescription className="font-mono text-xs">{q.name}</CardDescription>
                <CardTitle className="text-base">
                  {q.active} active · {q.waiting} waiting
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Failed: {q.failed} · Delayed: {q.delayed} · Completed: {q.completed}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent Transfer Jobs ({transfers.length})</CardTitle>
          <CardDescription>Metadata and verification status only.</CardDescription>
        </CardHeader>
        <CardContent>
          {query.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>File</TableHead>
                  <TableHead>Op</TableHead>
                  <TableHead>Size</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Verification</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transfers.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell className="max-w-xs truncate font-medium">
                      {t.sourceFileName}
                    </TableCell>
                    <TableCell className="uppercase text-xs">{t.operation}</TableCell>
                    <TableCell className="text-xs">{formatBytes(t.totalBytes)}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          t.status === "completed"
                            ? "secondary"
                            : t.status === "failed"
                              ? "destructive"
                              : "outline"
                        }
                      >
                        {t.status} ({t.progress}%)
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {t.verificationStatus}
                      {t.partialCompletion ? " · partial move" : ""}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateTime(t.createdAt)}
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

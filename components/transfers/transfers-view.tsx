"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Trash2,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiFetch } from "@/lib/api/client";
import { formatBytes, formatRelativeDate } from "@/lib/utils/format";

export interface TransferItem {
  id: string;
  sourceConnectionId: string;
  sourceConnectionName?: string;
  destinationConnectionId: string;
  destinationConnectionName?: string;
  sourceFileName: string;
  destinationName?: string;
  operation: "copy" | "move";
  status:
    | "queued"
    | "preparing"
    | "transferring"
    | "verifying"
    | "completed"
    | "failed"
    | "cancelled";
  totalBytes?: number;
  transferredBytes: number;
  progress: number;
  attempts: number;
  partialCompletion: boolean;
  error?: string;
  createdAt: string;
  completedAt?: string;
}

const ACTIVE_STATUSES = new Set(["queued", "preparing", "transferring", "verifying"]);

export function TransfersView({
  initialData,
}: {
  initialData?: { transfers: TransferItem[]; total: number };
}) {
  const queryClient = useQueryClient();
  const [filterTab, setFilterTab] = useState<"all" | "active" | "completed" | "failed">("all");

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["transfers"],
    queryFn: () => apiFetch<{ transfers: TransferItem[]; total: number }>("/api/v1/transfers"),
    initialData,
    refetchInterval: (query) => {
      const list = query.state.data?.transfers ?? [];
      return list.some((t) => ACTIVE_STATUSES.has(t.status)) ? 4000 : false;
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/transfers/${id}/cancel`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Transfer cancelled");
      void queryClient.invalidateQueries({ queryKey: ["transfers"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Cancel failed"),
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/transfers/${id}/retry`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Transfer re-queued");
      void queryClient.invalidateQueries({ queryKey: ["transfers"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Retry failed"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/transfers/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Transfer record removed");
      void queryClient.invalidateQueries({ queryKey: ["transfers"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Delete failed"),
  });

  const transfers = data?.transfers ?? [];
  const filtered = transfers.filter((t) => {
    if (filterTab === "active") return ACTIVE_STATUSES.has(t.status);
    if (filterTab === "completed") return t.status === "completed";
    if (filterTab === "failed") return t.status === "failed" || t.status === "cancelled";
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Transfers</h1>
          <p className="text-sm text-muted-foreground">
            Monitor cross-cloud copy and move jobs processed by DockMore background workers.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={`size-4 ${isFetching ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <Tabs value={filterTab} onValueChange={(v) => setFilterTab(v as typeof filterTab)}>
        <TabsList>
          <TabsTrigger value="all">All ({transfers.length})</TabsTrigger>
          <TabsTrigger value="active">
            Active ({transfers.filter((t) => ACTIVE_STATUSES.has(t.status)).length})
          </TabsTrigger>
          <TabsTrigger value="completed">
            Completed ({transfers.filter((t) => t.status === "completed").length})
          </TabsTrigger>
          <TabsTrigger value="failed">
            Failed / Cancelled (
            {transfers.filter((t) => t.status === "failed" || t.status === "cancelled").length})
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      ) : isError ? (
        <Card>
          <CardContent className="flex items-center justify-between py-6">
            <span className="flex items-center gap-2 text-sm text-destructive">
              <AlertTriangle className="size-4" />
              Failed to load transfer history.
            </span>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-12 text-center">
            <p className="text-sm font-medium">No transfers in this view</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Start a Copy or Move transfer from any file in the Explorer.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((job) => {
            const isActive = ACTIVE_STATUSES.has(job.status);
            return (
              <Card key={job.id}>
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <CardTitle className="flex items-center gap-2 text-base">
                        <Badge variant="outline" className="uppercase text-[10px]">
                          {job.operation}
                        </Badge>
                        <span className="truncate">
                          {job.destinationName || job.sourceFileName}
                        </span>
                      </CardTitle>
                      <CardDescription className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                        <span>{job.sourceConnectionName ?? "Source"}</span>
                        <ArrowRight className="size-3" />
                        <span>{job.destinationConnectionName ?? "Destination"}</span>
                        <span suppressHydrationWarning>
                          · Started {formatRelativeDate(job.createdAt)}
                        </span>
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          job.status === "completed"
                            ? "secondary"
                            : job.status === "failed"
                              ? "destructive"
                              : "outline"
                        }
                        className="capitalize"
                      >
                        {isActive && <Loader2 className="mr-1 size-3 animate-spin" />}
                        {job.status === "completed" && <CheckCircle2 className="mr-1 size-3" />}
                        {job.status}
                      </Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>
                        {formatBytes(job.transferredBytes)}
                        {job.totalBytes !== undefined ? ` / ${formatBytes(job.totalBytes)}` : ""}
                      </span>
                      <span>{job.progress}%</span>
                    </div>
                    <Progress value={job.progress} className="h-1.5" />
                  </div>

                  {job.partialCompletion && (
                    <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                      Partially completed move: destination copy was verified, but source deletion
                      failed. Retrying will safely finish removing the source without re-copying.
                    </div>
                  )}

                  {job.error && <p className="text-xs text-destructive">{job.error}</p>}

                  <div className="flex items-center gap-2">
                    {isActive && (
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => cancelMutation.mutate(job.id)}
                        disabled={cancelMutation.isPending}
                      >
                        <XCircle className="size-3.5" />
                        Cancel
                      </Button>
                    )}
                    {(job.status === "failed" || job.status === "cancelled") && (
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => retryMutation.mutate(job.id)}
                        disabled={retryMutation.isPending}
                      >
                        <RotateCcw className="size-3.5" />
                        Retry
                      </Button>
                    )}
                    {!isActive && (
                      <Button
                        variant="ghost"
                        size="xs"
                        className="ml-auto text-muted-foreground hover:text-destructive"
                        onClick={() => deleteMutation.mutate(job.id)}
                        disabled={deleteMutation.isPending}
                      >
                        <Trash2 className="size-3.5" />
                        Remove record
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

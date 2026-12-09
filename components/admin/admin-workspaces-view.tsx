"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, CheckCircle2, Layers } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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

interface AdminWorkspaceItem {
  id: string;
  name: string;
  slug: string;
  status: "active" | "suspended";
  ownerRole: string;
  planCode: string;
  subscriptionStatus: string;
  connectionCount: number;
}

export function AdminWorkspacesView() {
  const queryClient = useQueryClient();

  const workspacesQuery = useQuery({
    queryKey: ["admin-workspaces"],
    queryFn: () =>
      apiFetch<{ workspaces: AdminWorkspaceItem[]; total: number }>("/api/v1/admin/workspaces"),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "active" | "suspended" }) =>
      apiFetch(`/api/v1/admin/workspaces/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      toast.success("Workspace status updated");
      void queryClient.invalidateQueries({ queryKey: ["admin-workspaces"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Update failed"),
  });

  const workspaces = workspacesQuery.data?.workspaces ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <Layers className="size-5 text-primary" />
          Workspaces
        </h1>
        <p className="text-sm text-muted-foreground">
          Review workspace plans, connection counts, and suspension status without accessing user
          files.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            All Workspaces ({workspacesQuery.data?.total ?? 0})
          </CardTitle>
          <CardDescription>Audited workspace status controls.</CardDescription>
        </CardHeader>
        <CardContent>
          {workspacesQuery.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : (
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
                          disabled={toggleMutation.isPending || ws.ownerRole !== "user"}
                          onClick={() => toggleMutation.mutate({ id: ws.id, status: "suspended" })}
                        >
                          <Ban className="size-3.5" />
                          Suspend
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          size="xs"
                          disabled={toggleMutation.isPending}
                          onClick={() => toggleMutation.mutate({ id: ws.id, status: "active" })}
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
          )}
        </CardContent>
      </Card>
    </div>
  );
}

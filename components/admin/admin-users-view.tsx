"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, CheckCircle2, RefreshCw, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
import { formatDateTime } from "@/lib/utils/format";

interface AdminUserRow {
  id: string;
  userId: string;
  role: string;
  accountStatus: string;
  workspaceName: string | null;
  planCode: string;
  subscriptionStatus: string;
  createdAt: string;
}

const ROLES = ["user", "super_admin", "admin", "content_admin", "support_admin", "billing_admin"];

export function AdminUsersView() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");

  const usersQuery = useQuery({
    queryKey: ["admin-users", search],
    queryFn: () =>
      apiFetch<{ users: AdminUserRow[]; total: number }>(
        `/api/v1/admin/users?search=${encodeURIComponent(search)}`,
      ),
  });

  const updateUserMutation = useMutation({
    mutationFn: ({
      userId,
      role,
      accountStatus,
    }: {
      userId: string;
      role?: string;
      accountStatus?: string;
    }) =>
      apiFetch(`/api/v1/admin/users/${encodeURIComponent(userId)}`, {
        method: "PATCH",
        body: JSON.stringify({ role, accountStatus }),
      }),
    onSuccess: () => {
      toast.success("User profile updated");
      void queryClient.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Update failed"),
  });

  const users = usersQuery.data?.users ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <Users className="size-5 text-primary" />
            User Management
          </h1>
          <p className="text-sm text-muted-foreground">
            Manage account statuses and admin RBAC roles. Changes are logged in audit logs.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Input
            type="search"
            placeholder="Search by userId or role..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-60"
          />
          <Button variant="outline" size="sm" onClick={() => usersQuery.refetch()}>
            <RefreshCw className="size-4" />
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Registered Profiles ({usersQuery.data?.total ?? 0})
          </CardTitle>
          <CardDescription>
            Role changes take effect immediately on next server authorization check.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {usersQuery.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>User ID / Workspace</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell>
                      <p className="font-mono text-xs">{u.userId}</p>
                      <p className="text-xs text-muted-foreground">
                        {u.workspaceName ?? "No workspace"}
                      </p>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="uppercase">
                        {u.planCode} ({u.subscriptionStatus})
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Select
                        value={u.role}
                        onValueChange={(nextRole) => {
                          if (nextRole && nextRole !== u.role) {
                            updateUserMutation.mutate({ userId: u.userId, role: nextRole });
                          }
                        }}
                      >
                        <SelectTrigger className="h-8 w-36 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ROLES.map((r) => (
                            <SelectItem key={r} value={r}>
                              {r}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <Badge variant={u.accountStatus === "active" ? "secondary" : "destructive"}>
                        {u.accountStatus}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateTime(u.createdAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      {u.accountStatus === "active" ? (
                        <Button
                          variant="destructive"
                          size="xs"
                          disabled={updateUserMutation.isPending || u.role === "super_admin"}
                          onClick={() =>
                            updateUserMutation.mutate({
                              userId: u.userId,
                              accountStatus: "suspended",
                            })
                          }
                        >
                          <Ban className="size-3.5" />
                          Suspend
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          size="xs"
                          disabled={updateUserMutation.isPending}
                          onClick={() =>
                            updateUserMutation.mutate({
                              userId: u.userId,
                              accountStatus: "active",
                            })
                          }
                        >
                          <CheckCircle2 className="size-3.5" />
                          Restore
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

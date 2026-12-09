"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Sliders } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import type { PlanDefinition } from "@/config/plans";
import { apiFetch } from "@/lib/api/client";

export function AdminPlansView() {
  const queryClient = useQueryClient();
  const [editingPlan, setEditingPlan] = useState<PlanDefinition | null>(null);

  const plansQuery = useQuery({
    queryKey: ["admin-plans"],
    queryFn: () => apiFetch<{ plans: PlanDefinition[] }>("/api/v1/admin/plans"),
  });

  const savePlanMutation = useMutation({
    mutationFn: (plan: PlanDefinition) =>
      apiFetch(`/api/v1/admin/plans/${plan.code}`, {
        method: "PATCH",
        body: JSON.stringify({
          monthlyPrice: plan.monthlyPrice,
          yearlyPrice: plan.yearlyPrice,
          active: plan.active,
          limits: {
            maxConnections: plan.limits.maxConnections,
            monthlyTransferJobs: plan.limits.monthlyTransferJobs,
            maxFileOperations: plan.limits.maxFileOperations,
            monthlySyncExecutions: plan.limits.monthlySyncExecutions,
          },
        }),
      }),
    onSuccess: () => {
      toast.success("Plan configuration saved (new version recorded)");
      setEditingPlan(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-plans"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Save failed"),
  });

  const plans = plansQuery.data?.plans ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <Sliders className="size-5 text-primary" />
          Plans &amp; Quotas
        </h1>
        <p className="text-sm text-muted-foreground">
          Configure plan pricing and quotas centrally. Updates increment the plan version without
          silently altering existing historical subscriptions.
        </p>
      </div>

      {plansQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {plans.map((p) => (
            <Card key={p.code}>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base">{p.name}</CardTitle>
                  <Badge variant="outline">v{p.version}</Badge>
                </div>
                <CardDescription>
                  ${p.monthlyPrice}/mo · ${p.yearlyPrice}/yr ({p.currency})
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs text-muted-foreground">
                <p>Max connections: {p.limits.maxConnections}</p>
                <p>Monthly transfers: {p.limits.monthlyTransferJobs.toLocaleString()}</p>
                <p>Monthly file ops: {p.limits.maxFileOperations.toLocaleString()}</p>
                <p>Monthly sync runs: {p.limits.monthlySyncExecutions.toLocaleString()}</p>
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
      )}

      {editingPlan && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Edit Plan: {editingPlan.name}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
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
            <div className="space-y-1">
              <Label>Monthly File Operations</Label>
              <Input
                type="number"
                value={editingPlan.limits.maxFileOperations}
                onChange={(e) =>
                  setEditingPlan({
                    ...editingPlan,
                    limits: {
                      ...editingPlan.limits,
                      maxFileOperations: Number(e.target.value),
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
                Save Version
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setEditingPlan(null)}>
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, Receipt, RefreshCw } from "lucide-react";
import { useState } from "react";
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
import { formatDateTime } from "@/lib/utils/format";

interface AdminSubscriptionRow {
  id: string;
  workspaceName: string;
  planCode: string;
  planVersion: number;
  status: string;
  billingProvider: string | null;
  billingInterval: string | null;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
}

interface AdminPaymentRow {
  id: string;
  provider: string;
  providerPaymentId: string;
  amount: number;
  currency: string;
  status: string;
  description: string;
  createdAt: string;
}

interface WebhookEventRow {
  id: string;
  provider: string;
  eventId: string;
  eventType: string;
  status: string;
  error: string | null;
  processedAt: string;
}

interface ReconciliationResult {
  reconciledAt: string;
  downgradedCount: number;
  anomalies: {
    failedWebhookCount: number;
    pastDueCount: number;
    stalePastDueCount: number;
    mismatchedPaidWorkspaces: number;
  };
}

export function AdminSubscriptionsView() {
  const queryClient = useQueryClient();
  const [lastAudit, setLastAudit] = useState<ReconciliationResult | null>(null);

  const query = useQuery({
    queryKey: ["admin-subscriptions"],
    queryFn: () =>
      apiFetch<{ subscriptions: AdminSubscriptionRow[] }>("/api/v1/admin/subscriptions"),
  });

  const reconcileMutation = useMutation({
    mutationFn: () =>
      apiFetch<ReconciliationResult>("/api/v1/admin/billing/reconcile", {
        method: "POST",
      }),
    onSuccess: (res) => {
      setLastAudit(res);
      toast.success(
        `Reconciliation complete: ${res.downgradedCount} expired downgraded, ${res.anomalies.mismatchedPaidWorkspaces} mismatched workspaces flagged.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["admin-subscriptions"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-payments"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Reconciliation failed"),
  });

  const subs = query.data?.subscriptions ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <CreditCard className="size-5 text-primary" />
            Subscriptions
          </h1>
          <p className="text-sm text-muted-foreground">
            Workspace subscription status, plan versions, and billing providers.
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={reconcileMutation.isPending}
          onClick={() => reconcileMutation.mutate()}
        >
          <RefreshCw className="size-3.5" />
          {reconcileMutation.isPending ? "Reconciling..." : "Run Billing Reconciliation"}
        </Button>
      </div>

      {lastAudit && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Last Reconciliation Audit</CardTitle>
            <CardDescription className="text-xs">
              Ran at {formatDateTime(lastAudit.reconciledAt)} · Expired downgrades:{" "}
              {lastAudit.downgradedCount} · Past due: {lastAudit.anomalies.pastDueCount} · Failed
              webhooks: {lastAudit.anomalies.failedWebhookCount} · Paid-but-free mismatches:{" "}
              {lastAudit.anomalies.mismatchedPaidWorkspaces}
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">All Subscriptions ({subs.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {query.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Workspace</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Gateway</TableHead>
                  <TableHead>Period End</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {subs.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-medium">{s.workspaceName}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="uppercase">
                        {s.planCode} v{s.planVersion}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={s.status === "active" ? "secondary" : "destructive"}>
                        {s.status}
                        {s.cancelAtPeriodEnd ? " (cancelling)" : ""}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {s.billingProvider ?? "free"}{" "}
                      {s.billingInterval ? `· ${s.billingInterval}` : ""}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {s.currentPeriodEnd ? formatDateTime(s.currentPeriodEnd) : "—"}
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

export function AdminPaymentsView() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["admin-payments"],
    queryFn: () =>
      apiFetch<{ payments: AdminPaymentRow[]; webhookEvents: WebhookEventRow[] }>(
        "/api/v1/admin/payments",
      ),
  });

  const reconcileMutation = useMutation({
    mutationFn: () =>
      apiFetch<ReconciliationResult>("/api/v1/admin/billing/reconcile", {
        method: "POST",
      }),
    onSuccess: (res) => {
      toast.success(
        `Audit complete: ${res.anomalies.failedWebhookCount} failed webhooks, ${res.anomalies.mismatchedPaidWorkspaces} anomalies.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["admin-payments"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Reconciliation failed"),
  });

  const payments = query.data?.payments ?? [];
  const events = query.data?.webhookEvents ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <Receipt className="size-5 text-primary" />
            Payments &amp; Gateway Webhooks
          </h1>
          <p className="text-sm text-muted-foreground">
            Verified gateway payment records and idempotent webhook event log.
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={reconcileMutation.isPending}
          onClick={() => reconcileMutation.mutate()}
        >
          <RefreshCw className="size-3.5" />
          {reconcileMutation.isPending ? "Reconciling..." : "Reconcile Gateway State"}
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent Payments ({payments.length})</CardTitle>
          <CardDescription>Only verified server-side gateway payments appear here.</CardDescription>
        </CardHeader>
        <CardContent>
          {query.isLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : payments.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">No payments recorded yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Provider</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="capitalize">{p.provider}</TableCell>
                    <TableCell>
                      {p.amount} {p.currency}
                    </TableCell>
                    <TableCell>
                      <Badge variant={p.status === "paid" ? "secondary" : "destructive"}>
                        {p.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{p.description}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateTime(p.createdAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Billing Webhook Events ({events.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {query.isLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : events.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">No webhook events processed yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Gateway</TableHead>
                  <TableHead>Event Type</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Processed</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {events.map((ev) => (
                  <TableRow key={ev.id}>
                    <TableCell className="capitalize">{ev.provider}</TableCell>
                    <TableCell className="font-mono text-xs">{ev.eventType}</TableCell>
                    <TableCell>
                      <Badge variant={ev.status === "processed" ? "secondary" : "outline"}>
                        {ev.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateTime(ev.processedAt)}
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

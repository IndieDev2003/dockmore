"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Info,
  Loader2,
  Receipt,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { PlanDefinition } from "@/config/plans";
import { apiFetch } from "@/lib/api/client";
import { startWorkspaceCheckout } from "@/lib/billing/client/checkout";
import { formatBytes, formatDateTime } from "@/lib/utils/format";

function formatPlanPrice(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency || "USD",
      maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    }).format(amount);
  } catch {
    return `$${amount}`;
  }
}

export interface SubscriptionDetailsResponse {
  subscription: {
    planCode: string;
    effectivePlanCode: string;
    status: string;
    billingProvider: string | null;
    billingInterval: "monthly" | "yearly" | null;
    currency: string;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    gracePeriodEndsAt: string | null;
    inGracePeriod: boolean;
  };
  plan: PlanDefinition;
  availablePlans: PlanDefinition[];
  billingConfigured: boolean;
  billingProvider: string;
  gracePeriodDays: number;
}

export interface PaymentRecord {
  id: string;
  provider: string;
  providerPaymentId: string;
  amount: number;
  currency: string;
  status: string;
  description: string;
  paidAt: string | null;
  createdAt: string;
}

export interface InvoiceRecord {
  id: string;
  provider: string;
  providerInvoiceId: string;
  invoiceNumber: string | null;
  amount: number;
  currency: string;
  status: string;
  hostedInvoiceUrl: string | null;
  pdfUrl: string | null;
  issuedAt: string;
}

export function BillingView({
  initialSubscription,
  initialPayments,
  initialInvoices,
}: {
  initialSubscription?: SubscriptionDetailsResponse;
  initialPayments?: PaymentRecord[];
  initialInvoices?: InvoiceRecord[];
} = {}) {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const [interval, setInterval] = useState<"monthly" | "yearly">("monthly");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [activePlanCode, setActivePlanCode] = useState<"pro" | "power" | null>(null);

  const requestedPlanParam = searchParams.get("plan");
  const requestedPlan =
    requestedPlanParam === "pro" || requestedPlanParam === "power" ? requestedPlanParam : null;

  useEffect(() => {
    const checkout = searchParams.get("checkout");
    if (checkout === "verified") {
      toast.success(
        "Payment verified and subscription activated! Your new plan allowances are active.",
      );
      void queryClient.invalidateQueries({ queryKey: ["billing-subscription"] });
      void queryClient.invalidateQueries({ queryKey: ["billing-payments"] });
      void queryClient.invalidateQueries({ queryKey: ["billing-invoices"] });
    } else if (checkout === "pending") {
      toast.info(
        "Checkout completed! Subscription activation updates automatically once the verified billing webhook is processed.",
      );
      void queryClient.invalidateQueries({ queryKey: ["billing-subscription"] });
    } else if (checkout === "cancelled") {
      toast.info("Checkout was cancelled. Your current plan remains unchanged.");
    } else if (checkout === "failed") {
      toast.error(
        "Payment was not completed or could not be verified. Your current plan remains unchanged.",
      );
    }
  }, [searchParams, queryClient]);

  const subQuery = useQuery({
    queryKey: ["billing-subscription"],
    queryFn: () => apiFetch<SubscriptionDetailsResponse>("/api/v1/billing/subscription"),
    initialData: initialSubscription,
  });

  const paymentsQuery = useQuery({
    queryKey: ["billing-payments"],
    queryFn: () => apiFetch<{ payments: PaymentRecord[] }>("/api/v1/billing/payments"),
    initialData: initialPayments ? { payments: initialPayments } : undefined,
  });

  const invoicesQuery = useQuery({
    queryKey: ["billing-invoices"],
    queryFn: () => apiFetch<{ invoices: InvoiceRecord[] }>("/api/v1/billing/invoices"),
    initialData: initialInvoices ? { invoices: initialInvoices } : undefined,
  });

  const checkoutMutation = useMutation({
    mutationFn: async (planCode: "pro" | "power") => {
      setActivePlanCode(planCode);
      return startWorkspaceCheckout({
        planCode,
        billingInterval: interval,
      });
    },
    onSuccess: (res) => {
      if (res.status === "verified") {
        toast.success("Subscription verified and activated! Your new plan allowances are active.");
        void queryClient.invalidateQueries({ queryKey: ["billing-subscription"] });
        void queryClient.invalidateQueries({ queryKey: ["billing-payments"] });
        void queryClient.invalidateQueries({ queryKey: ["billing-invoices"] });
      } else if (res.status === "dismissed") {
        toast.info("Checkout was cancelled. Your current plan remains unchanged.");
      } else if (res.status === "failed") {
        toast.error(
          res.reason || "Payment failed. Please try again or use another payment method.",
        );
      }
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Unable to start checkout");
    },
    onSettled: () => {
      setActivePlanCode(null);
    },
  });

  const portalMutation = useMutation({
    mutationFn: () => apiFetch<{ portalUrl: string }>("/api/v1/billing/portal", { method: "POST" }),
    onSuccess: (res) => {
      window.location.href = res.portalUrl;
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Unable to open billing portal");
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () => apiFetch("/api/v1/billing/cancel", { method: "POST" }),
    onSuccess: () => {
      toast.success(
        "Subscription cancellation scheduled. Your storage connections and cloud files remain safe.",
      );
      setCancelOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["billing-subscription"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Unable to cancel subscription");
    },
  });

  if (subQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-52" />
        <Skeleton className="h-36 w-full rounded-xl" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    );
  }

  if (subQuery.isError || !subQuery.data) {
    return (
      <Card>
        <CardContent className="flex items-center justify-between py-6 text-sm text-destructive">
          <span className="flex items-center gap-2">
            <AlertTriangle className="size-4" />
            Failed to load billing details.
          </span>
          <Button variant="outline" size="sm" onClick={() => subQuery.refetch()}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  const { subscription, plan, availablePlans, billingConfigured, billingProvider } = subQuery.data;
  const payments = paymentsQuery.data?.payments ?? [];
  const invoices = invoicesQuery.data?.invoices ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Billing &amp; Subscription</h1>
        <p className="text-sm text-muted-foreground">
          Manage your DockMore platform plan. External cloud storage and bandwidth remain billed by
          your storage providers.
        </p>
      </div>

      {/* BYOS disclaimer */}
      <div className="flex items-start gap-2.5 rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" />
        <span>
          DockMore subscription fees cover management features, metadata indexing, and cross-cloud
          transfer workers — never storage capacity. Cancelling or downgrading never deletes your
          connections or external files.
        </span>
      </div>

      {/* Current Plan */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <CreditCard className="size-4" />
              Current Plan: {plan.name}
            </CardTitle>
            <CardDescription className="mt-1">
              Status:{" "}
              <Badge variant={subscription.inGracePeriod ? "destructive" : "secondary"}>
                {subscription.status}
              </Badge>
              {subscription.currentPeriodEnd && (
                <span className="ml-2">
                  {subscription.cancelAtPeriodEnd ? "Active until " : "Renews "}
                  {subscription.currentPeriodEnd.slice(0, 10)}
                </span>
              )}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {subscription.billingProvider === "stripe" && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => portalMutation.mutate()}
                disabled={portalMutation.isPending}
              >
                <ExternalLink className="size-4" />
                Billing Portal
              </Button>
            )}
            {subscription.planCode !== "free" && !subscription.cancelAtPeriodEnd && (
              <Button variant="destructive" size="sm" onClick={() => setCancelOpen(true)}>
                Cancel Subscription
              </Button>
            )}
          </div>
        </CardHeader>
        {subscription.inGracePeriod && subscription.gracePeriodEndsAt && (
          <CardContent className="pt-0">
            <Alert variant="destructive">
              <AlertTriangle />
              <AlertDescription className="text-xs">
                Your recent payment failed. You are currently in a grace period until{" "}
                <strong>{subscription.gracePeriodEndsAt.slice(0, 10)}</strong>. Update your payment
                method in the Billing Portal to prevent downgrade to Free.
              </AlertDescription>
            </Alert>
          </CardContent>
        )}
      </Card>

      {/* Plan selection */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Available Plans</h2>
          <Tabs value={interval} onValueChange={(v) => setInterval(v as "monthly" | "yearly")}>
            <TabsList>
              <TabsTrigger value="monthly">Monthly</TabsTrigger>
              <TabsTrigger value="yearly">Yearly</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {!billingConfigured && (
          <p className="text-xs text-muted-foreground">
            Payment gateway ({billingProvider}) keys are not configured in this environment. Plan
            upgrades require server-side gateway configuration and verified webhooks.
          </p>
        )}

        <div className="grid gap-4 md:grid-cols-3">
          {availablePlans.map((p) => {
            const isCurrent = subscription.effectivePlanCode === p.code;
            const isSelected = !isCurrent && requestedPlan === p.code;
            const isCheckoutLoading = checkoutMutation.isPending && activePlanCode === p.code;
            const price = interval === "yearly" ? p.yearlyPrice : p.monthlyPrice;

            return (
              <Card
                key={p.code}
                className={
                  isCurrent
                    ? "border-primary"
                    : isSelected
                      ? "border-primary/70 ring-1 ring-primary/30"
                      : undefined
                }
              >
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base">{p.name}</CardTitle>
                    {isCurrent ? (
                      <Badge>Current</Badge>
                    ) : isSelected ? (
                      <Badge variant="outline">Selected</Badge>
                    ) : null}
                  </div>
                  <CardDescription>{p.description}</CardDescription>
                  <p className="pt-2 text-2xl font-bold">
                    {formatPlanPrice(price, p.currency)}
                    <span className="text-xs font-normal text-muted-foreground">
                      /{interval === "yearly" ? "year" : "month"}
                    </span>
                  </p>
                </CardHeader>
                <CardContent className="space-y-2 text-xs text-muted-foreground">
                  <p className="flex items-center gap-1.5">
                    <CheckCircle2 className="size-3.5 text-emerald-500" />
                    {p.limits.maxConnections} storage connections
                  </p>
                  <p className="flex items-center gap-1.5">
                    <CheckCircle2 className="size-3.5 text-emerald-500" />
                    {p.limits.monthlyTransferJobs.toLocaleString()} transfers/mo (
                    {formatBytes(p.limits.monthlyTransferBytes)})
                  </p>
                  <p className="flex items-center gap-1.5">
                    <CheckCircle2 className="size-3.5 text-emerald-500" />
                    {p.limits.maxFileOperations.toLocaleString()} file ops/mo
                  </p>
                  <p className="flex items-center gap-1.5">
                    <CheckCircle2 className="size-3.5 text-emerald-500" />
                    {p.limits.scheduledSyncEnabled
                      ? "Scheduled metadata sync"
                      : "Manual metadata sync"}
                  </p>

                  <div className="pt-3">
                    {isCurrent ? (
                      <Button variant="outline" size="sm" className="w-full" disabled>
                        Active Plan
                      </Button>
                    ) : p.code === "free" ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full"
                        onClick={() => setCancelOpen(true)}
                      >
                        Downgrade to Free
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        className="w-full"
                        disabled={!billingConfigured || checkoutMutation.isPending}
                        onClick={() => checkoutMutation.mutate(p.code as "pro" | "power")}
                      >
                        {isCheckoutLoading && <Loader2 className="size-3.5 animate-spin" />}
                        Upgrade to {p.name}
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Payment & Invoice history */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Payment History</CardTitle>
            <CardDescription>Verified transactions recorded from billing webhooks.</CardDescription>
          </CardHeader>
          <CardContent>
            {payments.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No payments recorded.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payments.map((pay) => (
                    <TableRow key={pay.id}>
                      <TableCell className="text-xs" suppressHydrationWarning>
                        {formatDateTime(pay.paidAt ?? pay.createdAt)}
                      </TableCell>
                      <TableCell className="text-xs font-medium">
                        {pay.amount.toFixed(2)} {pay.currency}
                      </TableCell>
                      <TableCell>
                        <Badge variant={pay.status === "paid" ? "secondary" : "destructive"}>
                          {pay.status}
                        </Badge>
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
            <CardTitle className="flex items-center gap-2 text-base">
              <Receipt className="size-4" />
              Invoices
            </CardTitle>
            <CardDescription>Provider-issued invoice references.</CardDescription>
          </CardHeader>
          <CardContent>
            {invoices.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No invoices yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Invoice</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Link</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invoices.map((inv) => (
                    <TableRow key={inv.id}>
                      <TableCell className="text-xs font-medium">
                        {inv.invoiceNumber ?? inv.providerInvoiceId}
                      </TableCell>
                      <TableCell className="text-xs">
                        {inv.amount.toFixed(2)} {inv.currency}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{inv.status}</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {(inv.hostedInvoiceUrl || inv.pdfUrl) && (
                          <Button
                            variant="ghost"
                            size="xs"
                            render={
                              <a
                                href={inv.hostedInvoiceUrl ?? inv.pdfUrl ?? "#"}
                                target="_blank"
                                rel="noreferrer"
                              />
                            }
                          >
                            View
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

      {/* Cancel confirmation dialog */}
      <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel paid subscription?</AlertDialogTitle>
            <AlertDialogDescription>
              Your workspace will move to the Free tier at the end of the paid period. All connected
              storage accounts, metadata, and external cloud files are preserved and will never be
              deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep Plan</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => cancelMutation.mutate()}
              disabled={cancelMutation.isPending}
            >
              Confirm Cancellation
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

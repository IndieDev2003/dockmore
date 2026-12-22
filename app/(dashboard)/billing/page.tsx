import type { Metadata } from "next";
import { Suspense } from "react";
import {
  BillingView,
  type InvoiceRecord,
  type PaymentRecord,
  type SubscriptionDetailsResponse,
} from "@/components/billing/billing-view";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageTenantContext } from "@/lib/authorization/tenant";
import { toClientJson } from "@/lib/serialization";
import {
  getWorkspaceSubscriptionDetails,
  listWorkspaceInvoices,
  listWorkspacePayments,
} from "@/modules/billing/billing.service";

export const metadata: Metadata = {
  title: "Billing & Plan",
};

async function BillingContent() {
  const ctx = await requirePageTenantContext();
  const [subscription, payments, invoices] = await Promise.all([
    getWorkspaceSubscriptionDetails(ctx.workspaceId),
    listWorkspacePayments(ctx.workspaceId),
    listWorkspaceInvoices(ctx.workspaceId),
  ]);
  return (
    <BillingView
      initialSubscription={toClientJson<SubscriptionDetailsResponse>(subscription)}
      initialPayments={toClientJson<PaymentRecord[]>(payments)}
      initialInvoices={toClientJson<InvoiceRecord[]>(invoices)}
    />
  );
}

export default function BillingPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
      <BillingContent />
    </Suspense>
  );
}

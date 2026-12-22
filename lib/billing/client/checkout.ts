import { apiFetch } from "@/lib/api/client";
import { submitPayuHostedCheckout } from "@/lib/billing/client/payu-checkout";
import type { BillingProviderName, CheckoutResult } from "@/lib/billing/contracts";

export interface VerifyCheckoutResponse {
  verified: true;
  duplicate: boolean;
  subscription: {
    planCode: string;
    status: string;
    billingProvider: string | null;
    billingInterval: "monthly" | "yearly" | null;
    currentPeriodEnd: string | null;
  };
}

export type WorkspaceCheckoutOutcome =
  | { status: "redirected" }
  | { status: "dismissed" }
  | { status: "failed"; reason: string; code?: string }
  | { status: "verified"; verification: VerifyCheckoutResponse };

export async function startWorkspaceCheckout(input: {
  planCode: "pro" | "power";
  billingInterval: "monthly" | "yearly";
  provider?: BillingProviderName;
}): Promise<WorkspaceCheckoutOutcome> {
  const result = await apiFetch<CheckoutResult>("/api/v1/billing/checkout", {
    method: "POST",
    body: JSON.stringify(input),
  });

  if (result.mode === "payu_form_post" && result.payu) {
    submitPayuHostedCheckout(result.payu);
    return { status: "redirected" };
  }

  window.location.href = result.checkoutUrl;
  return { status: "redirected" };
}

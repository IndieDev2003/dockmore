import { apiFetch } from "@/lib/api/client";
import { openRazorpaySubscriptionCheckout } from "@/lib/billing/client/razorpay-checkout";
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

  if (result.mode === "razorpay_checkout" && result.razorpay) {
    const outcome = await openRazorpaySubscriptionCheckout(result.razorpay);

    if (outcome.status === "dismissed") {
      return { status: "dismissed" };
    }

    if (outcome.status === "failed") {
      return {
        status: "failed",
        reason: outcome.reason,
        code: outcome.code,
      };
    }

    const verification = await apiFetch<VerifyCheckoutResponse>("/api/v1/billing/verify", {
      method: "POST",
      body: JSON.stringify({
        provider: "razorpay",
        paymentId: outcome.payload.razorpay_payment_id,
        subscriptionId: outcome.payload.razorpay_subscription_id,
        signature: outcome.payload.razorpay_signature,
      }),
    });

    return {
      status: "verified",
      verification,
    };
  }

  window.location.href = result.checkoutUrl;
  return { status: "redirected" };
}

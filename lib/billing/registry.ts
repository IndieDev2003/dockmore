import { RazorpayBillingAdapter } from "@/lib/billing/adapters/razorpay.adapter";
import { StripeBillingAdapter } from "@/lib/billing/adapters/stripe.adapter";
import type { BillingProvider, BillingProviderName } from "@/lib/billing/contracts";
import { ValidationError } from "@/lib/errors";

const adapters: Record<BillingProviderName, BillingProvider> = {
  stripe: new StripeBillingAdapter(),
  razorpay: new RazorpayBillingAdapter(),
};

export function getConfiguredBillingProviderName(): BillingProviderName {
  const configured = process.env.BILLING_PROVIDER?.trim().toLowerCase();
  if (configured === "razorpay") {
    return "razorpay";
  }
  if (configured === "stripe") {
    return "stripe";
  }
  if (!adapters.stripe.isConfigured() && adapters.razorpay.isConfigured()) {
    return "razorpay";
  }
  return "stripe";
}

export function getConfiguredBillingProviders(): BillingProviderName[] {
  const result: BillingProviderName[] = [];
  if (adapters.stripe.isConfigured()) {
    result.push("stripe");
  }
  if (adapters.razorpay.isConfigured()) {
    result.push("razorpay");
  }
  return result;
}

export function getBillingProviderAdapter(name?: string): BillingProvider {
  const target = (name?.trim().toLowerCase() || getConfiguredBillingProviderName()) as string;
  if (target === "stripe" || target === "razorpay") {
    return adapters[target];
  }
  throw new ValidationError(
    `Unsupported billing provider "${target}"`,
    undefined,
    "UNSUPPORTED_BILLING_PROVIDER",
  );
}

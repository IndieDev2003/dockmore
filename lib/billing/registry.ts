import { PayuBillingAdapter } from "@/lib/billing/adapters/payu.adapter";
import { StripeBillingAdapter } from "@/lib/billing/adapters/stripe.adapter";
import type { BillingProvider, BillingProviderName } from "@/lib/billing/contracts";
import { ValidationError } from "@/lib/errors";

const adapters: Record<BillingProviderName, BillingProvider> = {
  stripe: new StripeBillingAdapter(),
  payu: new PayuBillingAdapter(),
};

export function getConfiguredBillingProviderName(): BillingProviderName {
  const configured = process.env.BILLING_PROVIDER?.trim().toLowerCase();
  if (configured === "payu") {
    return "payu";
  }
  if (configured === "stripe") {
    return "stripe";
  }
  if (!adapters.stripe.isConfigured() && adapters.payu.isConfigured()) {
    return "payu";
  }
  return "stripe";
}

export function getConfiguredBillingProviders(): BillingProviderName[] {
  const result: BillingProviderName[] = [];
  if (adapters.stripe.isConfigured()) {
    result.push("stripe");
  }
  if (adapters.payu.isConfigured()) {
    result.push("payu");
  }
  return result;
}

export function getBillingProviderAdapter(name?: string): BillingProvider {
  const target = (name?.trim().toLowerCase() || getConfiguredBillingProviderName()) as string;
  if (target === "stripe" || target === "payu") {
    return adapters[target];
  }
  throw new ValidationError(
    `Unsupported billing provider "${target}"`,
    undefined,
    "UNSUPPORTED_BILLING_PROVIDER",
  );
}

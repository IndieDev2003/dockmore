import type { BillingInterval, PlanCode } from "@/config/plans";

export type BillingProviderName = "stripe" | "razorpay";

export type CheckoutFlowMode = "redirect" | "razorpay_checkout";

export interface RazorpayCheckoutClientConfig {
  keyId: string;
  subscriptionId: string;
  name: string;
  description: string;
  prefill: {
    name: string;
    email: string;
  };
  notes: {
    workspaceId: string;
    planCode: Exclude<PlanCode, "free">;
    billingInterval: BillingInterval;
  };
}

export interface CreateCustomerInput {
  userId: string;
  workspaceId: string;
  email: string;
  name: string;
}

export interface CustomerResult {
  providerCustomerId: string;
}

export interface CheckoutInput {
  userId: string;
  workspaceId: string;
  email: string;
  name: string;
  planCode: Exclude<PlanCode, "free">;
  planName?: string;
  billingInterval: BillingInterval;
  providerCustomerId?: string | null;
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutResult {
  provider: BillingProviderName;
  mode: CheckoutFlowMode;
  checkoutSessionId: string;
  checkoutUrl: string;
  providerCustomerId?: string;
  razorpay?: RazorpayCheckoutClientConfig;
}

export interface VerifyCheckoutPaymentInput {
  workspaceId: string;
  userId: string;
  paymentId: string;
  subscriptionId: string;
  signature: string;
}

export interface VerifyCheckoutPaymentResult {
  verified: true;
  event: VerifiedWebhook;
}

export interface PortalInput {
  providerCustomerId: string;
  returnUrl: string;
}

export interface PortalResult {
  portalUrl: string;
}

export interface CancelSubscriptionInput {
  providerSubscriptionId: string;
  immediate?: boolean;
}

export interface WebhookInput {
  rawBody: string;
  headers: Record<string, string | undefined>;
}

export type BillingEventType =
  | "subscription.activated"
  | "subscription.renewed"
  | "subscription.payment_failed"
  | "subscription.cancelled"
  | "subscription.expired"
  | "payment.paid"
  | "payment.failed"
  | "payment.refunded"
  | "invoice.finalized"
  | "ignored";

export interface VerifiedWebhook {
  provider: BillingProviderName;
  eventId: string;
  rawEventType: string;
  eventType: BillingEventType;
  workspaceId?: string;
  ownerId?: string;
  planCode?: Exclude<PlanCode, "free">;
  billingInterval?: BillingInterval;
  providerCustomerId?: string;
  providerSubscriptionId?: string;
  currentPeriodStart?: Date;
  currentPeriodEnd?: Date;
  cancelAtPeriodEnd?: boolean;
  payment?: {
    providerPaymentId: string;
    providerOrderId?: string | null;
    amount: number;
    currency: string;
    status: "pending" | "paid" | "failed" | "refunded" | "partially_refunded";
    description: string;
    paidAt?: Date | null;
  };
  invoice?: {
    providerInvoiceId: string;
    invoiceNumber?: string | null;
    amount: number;
    currency: string;
    status: "draft" | "open" | "paid" | "void" | "uncollectible";
    hostedInvoiceUrl?: string | null;
    pdfUrl?: string | null;
    issuedAt: Date;
  };
}

export interface BillingProvider {
  readonly provider: BillingProviderName;
  isConfigured(): boolean;
  createCustomer(input: CreateCustomerInput): Promise<CustomerResult>;
  createCheckoutSession(input: CheckoutInput): Promise<CheckoutResult>;
  verifyCheckoutPayment?(input: VerifyCheckoutPaymentInput): Promise<VerifyCheckoutPaymentResult>;
  createPortalSession(input: PortalInput): Promise<PortalResult>;
  cancelSubscription(input: CancelSubscriptionInput): Promise<void>;
  verifyWebhook(input: WebhookInput): Promise<VerifiedWebhook>;
}

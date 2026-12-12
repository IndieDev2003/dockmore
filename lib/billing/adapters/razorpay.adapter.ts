import crypto from "node:crypto";
import Razorpay from "razorpay";
import type { RazorpayPaginationOptions } from "razorpay/dist/types/api";
import type { Customers } from "razorpay/dist/types/customers";
import type { Payments } from "razorpay/dist/types/payments";
import type { Subscriptions } from "razorpay/dist/types/subscriptions";
import {
  validatePaymentVerification,
  validateWebhookSignature,
} from "razorpay/dist/utils/razorpay-utils";
import type { BillingInterval, PlanCode } from "@/config/plans";
import type {
  BillingProvider,
  CancelSubscriptionInput,
  CheckoutInput,
  CheckoutResult,
  CreateCustomerInput,
  CustomerResult,
  PortalInput,
  PortalResult,
  VerifiedWebhook,
  VerifyCheckoutPaymentInput,
  VerifyCheckoutPaymentResult,
  WebhookInput,
} from "@/lib/billing/contracts";
import { AuthorizationError, ProviderError, ValidationError } from "@/lib/errors";

const HEX_SHA256_REGEX = /^[0-9a-fA-F]{64}$/;

export interface RazorpaySdkClient {
  customers: {
    create(
      params: Customers.RazorpayCustomerCreateRequestBody,
    ): Promise<Customers.RazorpayCustomer>;
    all(params?: RazorpayPaginationOptions): Promise<{
      entity: string;
      count: number;
      items: Array<Customers.RazorpayCustomer>;
    }>;
  };
  subscriptions: {
    create(
      params:
        | Subscriptions.RazorpaySubscriptionCreateRequestBody
        | Subscriptions.RazorpaySubscriptionLinkCreateRequestBody,
    ): Promise<Subscriptions.RazorpaySubscription>;
    fetch(subscriptionId: string): Promise<Subscriptions.RazorpaySubscription>;
    cancel(
      subscriptionId: string,
      cancelAtCycleEnd?: boolean | number,
    ): Promise<Subscriptions.RazorpaySubscription>;
  };
  payments: {
    fetch(paymentId: string): Promise<Payments.RazorpayPayment>;
  };
}

export type RazorpayClientFactory = (creds: {
  keyId: string;
  keySecret: string;
}) => RazorpaySdkClient;

const defaultRazorpayClientFactory: RazorpayClientFactory = ({ keyId, keySecret }) =>
  new Razorpay({
    key_id: keyId,
    key_secret: keySecret,
  });

function mapRazorpayError(error: unknown): ProviderError {
  if (error instanceof ProviderError) {
    return error;
  }

  let message = "Razorpay API request failed";
  let rawStatus: number | undefined;

  if (error && typeof error === "object") {
    const errObj = error as {
      statusCode?: number | string;
      message?: string;
      error?: { description?: string };
    };
    if (typeof errObj.error?.description === "string" && errObj.error.description.trim()) {
      message = errObj.error.description;
    } else if (typeof errObj.message === "string" && errObj.message.trim()) {
      message = errObj.message;
    }
    if (typeof errObj.statusCode === "number") {
      rawStatus = errObj.statusCode;
    } else if (typeof errObj.statusCode === "string") {
      const parsed = Number.parseInt(errObj.statusCode, 10);
      if (!Number.isNaN(parsed)) {
        rawStatus = parsed;
      }
    }
  }

  return new ProviderError(message, {
    code: "RAZORPAY_API_ERROR",
    statusCode: rawStatus !== undefined && rawStatus >= 400 && rawStatus < 500 ? 400 : 502,
    cause: error,
  });
}

async function callRazorpaySdk<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw mapRazorpayError(error);
  }
}

function isCustomerAlreadyExistsError(error: unknown): boolean {
  if (error instanceof ProviderError) {
    return /customer already exists/i.test(error.message);
  }
  if (error && typeof error === "object") {
    const errObj = error as {
      message?: string;
      error?: { description?: string };
    };
    const msg = errObj.error?.description ?? errObj.message ?? "";
    return /customer already exists/i.test(msg);
  }
  return false;
}

async function findExistingCustomerByEmail(
  client: RazorpaySdkClient,
  email: string,
): Promise<string | undefined> {
  const normalizedTarget = email.trim().toLowerCase();
  if (!normalizedTarget) return undefined;

  const pageSize = 100;
  const maxPages = 5;

  for (let page = 0; page < maxPages; page += 1) {
    const res = await callRazorpaySdk(() =>
      client.customers.all({ count: pageSize, skip: page * pageSize }),
    );
    const items = res.items ?? [];
    const match = items.find((c) => c.email?.trim().toLowerCase() === normalizedTarget);
    if (match?.id) {
      return match.id;
    }
    if (items.length < pageSize) {
      break;
    }
  }

  return undefined;
}

function getRazorpayPlanEnvMap(): Array<{
  planCode: Exclude<PlanCode, "free">;
  billingInterval: BillingInterval;
  planId: string | undefined;
}> {
  return [
    {
      planCode: "pro",
      billingInterval: "monthly",
      planId: process.env.RAZORPAY_PLAN_PRO_MONTHLY?.trim(),
    },
    {
      planCode: "pro",
      billingInterval: "yearly",
      planId: process.env.RAZORPAY_PLAN_PRO_YEARLY?.trim(),
    },
    {
      planCode: "power",
      billingInterval: "monthly",
      planId: process.env.RAZORPAY_PLAN_POWER_MONTHLY?.trim(),
    },
    {
      planCode: "power",
      billingInterval: "yearly",
      planId: process.env.RAZORPAY_PLAN_POWER_YEARLY?.trim(),
    },
  ];
}

function getRazorpayPlanId(planCode: Exclude<PlanCode, "free">, interval: BillingInterval): string {
  const match = getRazorpayPlanEnvMap().find(
    (entry) => entry.planCode === planCode && entry.billingInterval === interval,
  );
  if (!match?.planId) {
    throw new ValidationError(
      `Razorpay plan ID is not configured for ${planCode} (${interval}). Configure RAZORPAY_PLAN_${planCode.toUpperCase()}_${interval.toUpperCase()}.`,
    );
  }
  return match.planId;
}

export function resolveRazorpayPlanMetadata(planId: string | undefined): {
  planCode?: Exclude<PlanCode, "free">;
  billingInterval?: BillingInterval;
} {
  if (!planId) return {};
  const normalized = planId.trim();
  const match = getRazorpayPlanEnvMap().find((entry) => entry.planId === normalized);
  if (!match) return {};
  return {
    planCode: match.planCode,
    billingInterval: match.billingInterval,
  };
}

export function verifyRazorpaySubscriptionSignature(params: {
  paymentId: string;
  subscriptionId: string;
  signature: string;
  keySecret: string;
}): void {
  const paymentId = params.paymentId.trim();
  const subscriptionId = params.subscriptionId.trim();
  const signature = params.signature.trim();

  if (!paymentId || !subscriptionId) {
    throw new ValidationError(
      "Missing Razorpay paymentId or subscriptionId",
      undefined,
      "INVALID_PAYMENT_SIGNATURE",
    );
  }

  if (!HEX_SHA256_REGEX.test(signature)) {
    throw new ValidationError(
      "Malformed Razorpay payment signature",
      undefined,
      "INVALID_PAYMENT_SIGNATURE",
    );
  }

  // Official Razorpay SDK verifies `${razorpay_payment_id}|${razorpay_subscription_id}` with keySecret.
  let valid = false;
  try {
    valid = validatePaymentVerification(
      {
        subscription_id: subscriptionId,
        payment_id: paymentId,
      },
      signature,
      params.keySecret,
    );
  } catch {
    valid = false;
  }

  if (!valid) {
    throw new ValidationError(
      "Invalid Razorpay payment signature",
      undefined,
      "INVALID_PAYMENT_SIGNATURE",
    );
  }
}

export function verifyRazorpayWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  webhookSecret: string,
): void {
  if (!signatureHeader) {
    throw new ValidationError("Missing x-razorpay-signature header", undefined, "INVALID_WEBHOOK");
  }
  const trimmed = signatureHeader.trim();
  if (!HEX_SHA256_REGEX.test(trimmed)) {
    throw new ValidationError("Malformed Razorpay webhook signature", undefined, "INVALID_WEBHOOK");
  }

  let valid = false;
  try {
    valid = validateWebhookSignature(rawBody, trimmed, webhookSecret);
  } catch {
    valid = false;
  }

  if (!valid) {
    throw new ValidationError("Invalid Razorpay webhook signature", undefined, "INVALID_WEBHOOK");
  }
}

function getHeader(headers: Record<string, string | undefined>, name: string): string | undefined {
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return v;
  }
  return undefined;
}

function normalizeNotes(notes: unknown): Record<string, string | undefined> {
  if (!notes || Array.isArray(notes) || typeof notes !== "object") {
    return {};
  }
  return notes as Record<string, string | undefined>;
}

export class RazorpayBillingAdapter implements BillingProvider {
  public readonly provider = "razorpay" as const;
  private readonly clientFactory: RazorpayClientFactory;

  constructor(clientFactory: RazorpayClientFactory = defaultRazorpayClientFactory) {
    this.clientFactory = clientFactory;
  }

  isConfigured(): boolean {
    return Boolean(process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim());
  }

  private requireCredentials(): { keyId: string; keySecret: string } {
    const keyId = process.env.RAZORPAY_KEY_ID?.trim();
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
    if (!keyId || !keySecret) {
      throw new ValidationError(
        "Razorpay billing is not configured on this server (missing RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET).",
        undefined,
        "BILLING_NOT_CONFIGURED",
      );
    }
    return { keyId, keySecret };
  }

  private createClient(): { client: RazorpaySdkClient; keyId: string; keySecret: string } {
    const { keyId, keySecret } = this.requireCredentials();
    return {
      client: this.clientFactory({ keyId, keySecret }),
      keyId,
      keySecret,
    };
  }

  async createCustomer(input: CreateCustomerInput): Promise<CustomerResult> {
    const { client } = this.createClient();
    try {
      const customer = await callRazorpaySdk(() =>
        client.customers.create({
          name: input.name,
          email: input.email,
          fail_existing: "0" as unknown as 0,
          notes: {
            userId: input.userId,
            workspaceId: input.workspaceId,
          },
        }),
      );
      return { providerCustomerId: customer.id };
    } catch (error) {
      if (isCustomerAlreadyExistsError(error)) {
        const existingId = await findExistingCustomerByEmail(client, input.email);
        if (existingId) {
          return { providerCustomerId: existingId };
        }
      }
      throw mapRazorpayError(error);
    }
  }

  async createCheckoutSession(input: CheckoutInput): Promise<CheckoutResult> {
    const { client, keyId } = this.createClient();
    const planId = getRazorpayPlanId(input.planCode, input.billingInterval);

    let customerId = input.providerCustomerId ?? undefined;
    if (!customerId) {
      try {
        const created = await this.createCustomer({
          userId: input.userId,
          workspaceId: input.workspaceId,
          email: input.email,
          name: input.name,
        });
        customerId = created.providerCustomerId;
      } catch (error) {
        if (!isCustomerAlreadyExistsError(error)) {
          throw error;
        }
        // Razorpay subscriptions.create does not require customer_id; Razorpay attaches it on payment.
        customerId = undefined;
      }
    }

    const subscription = await callRazorpaySdk(() =>
      client.subscriptions.create({
        plan_id: planId,
        customer_notify: 1,
        total_count: input.billingInterval === "yearly" ? 10 : 120,
        notes: {
          workspaceId: input.workspaceId,
          ownerId: input.userId,
          planCode: input.planCode,
          billingInterval: input.billingInterval,
        },
      }),
    );

    const planLabel = input.planName?.trim() || input.planCode.toUpperCase();
    const intervalLabel = input.billingInterval === "yearly" ? "Yearly" : "Monthly";
    const merchantName = process.env.NEXT_PUBLIC_BUSINESS_LEGAL_NAME?.trim() || "DockMore";

    return {
      provider: "razorpay",
      mode: "razorpay_checkout",
      checkoutSessionId: subscription.id,
      checkoutUrl: subscription.short_url,
      providerCustomerId: customerId,
      razorpay: {
        keyId,
        subscriptionId: subscription.id,
        name: merchantName,
        description: `${planLabel} Plan (${intervalLabel})`,
        prefill: {
          name: input.name,
          email: input.email,
        },
        notes: {
          workspaceId: input.workspaceId,
          planCode: input.planCode,
          billingInterval: input.billingInterval,
        },
      },
    };
  }

  async verifyCheckoutPayment(
    input: VerifyCheckoutPaymentInput,
  ): Promise<VerifyCheckoutPaymentResult> {
    const { client, keySecret } = this.createClient();

    verifyRazorpaySubscriptionSignature({
      paymentId: input.paymentId,
      subscriptionId: input.subscriptionId,
      signature: input.signature,
      keySecret,
    });

    const [sub, payment] = await callRazorpaySdk(() =>
      Promise.all([
        client.subscriptions.fetch(input.subscriptionId),
        client.payments.fetch(input.paymentId),
      ]),
    );

    const notes = normalizeNotes(sub.notes);
    if (!notes.workspaceId || notes.workspaceId !== input.workspaceId) {
      throw new AuthorizationError(
        "Razorpay subscription does not belong to the active workspace",
        "SUBSCRIPTION_WORKSPACE_MISMATCH",
      );
    }

    if (notes.ownerId && notes.ownerId !== input.userId) {
      throw new AuthorizationError(
        "Razorpay subscription does not belong to the authenticated user",
        "SUBSCRIPTION_OWNER_MISMATCH",
      );
    }

    if (sub.status !== "active" && sub.status !== "authenticated") {
      throw new ValidationError(
        "Razorpay subscription is not active or authenticated yet",
        { status: sub.status },
        "PAYMENT_NOT_CONFIRMED",
      );
    }

    if (payment.status !== "captured" && payment.status !== "authorized") {
      throw new ValidationError(
        "Razorpay payment has not been confirmed",
        { status: payment.status },
        "PAYMENT_NOT_CONFIRMED",
      );
    }

    const planFallback = resolveRazorpayPlanMetadata(sub.plan_id);
    const planCode =
      notes.planCode === "pro" || notes.planCode === "power"
        ? notes.planCode
        : planFallback.planCode;
    const billingInterval =
      notes.billingInterval === "monthly" || notes.billingInterval === "yearly"
        ? notes.billingInterval
        : planFallback.billingInterval;

    if (!planCode) {
      throw new ValidationError("Unable to resolve DockMore plan for Razorpay subscription");
    }

    const startEpoch =
      typeof sub.current_start === "number"
        ? sub.current_start
        : typeof sub.start_at === "number"
          ? sub.start_at
          : undefined;
    const endEpoch =
      typeof sub.current_end === "number"
        ? sub.current_end
        : typeof sub.charge_at === "number"
          ? sub.charge_at
          : undefined;

    const amountPaise =
      typeof payment.amount === "number" ? payment.amount : Number(payment.amount) || 0;
    const currency = typeof payment.currency === "string" ? payment.currency.toUpperCase() : "INR";

    const event: VerifiedWebhook = {
      provider: "razorpay",
      eventId: `checkout_verify:${sub.id}:${payment.id}`,
      rawEventType: "razorpay.checkout.verified",
      eventType: "subscription.activated",
      workspaceId: input.workspaceId,
      ownerId: input.userId,
      planCode,
      billingInterval,
      providerCustomerId: typeof sub.customer_id === "string" ? sub.customer_id : undefined,
      providerSubscriptionId: sub.id,
      currentPeriodStart: typeof startEpoch === "number" ? new Date(startEpoch * 1000) : undefined,
      currentPeriodEnd: typeof endEpoch === "number" ? new Date(endEpoch * 1000) : undefined,
      cancelAtPeriodEnd: false,
      payment: {
        providerPaymentId: payment.id,
        providerOrderId: typeof payment.order_id === "string" ? payment.order_id : null,
        amount: amountPaise / 100,
        currency,
        status: "paid",
        description: "DockMore Razorpay subscription charge",
        paidAt:
          typeof payment.created_at === "number" ? new Date(payment.created_at * 1000) : new Date(),
      },
    };

    return {
      verified: true,
      event,
    };
  }

  async createPortalSession(input: PortalInput): Promise<PortalResult> {
    // Razorpay manages subscriptions via API/hosted subscription short_url; redirect back to DockMore billing.
    return { portalUrl: input.returnUrl };
  }

  async cancelSubscription(input: CancelSubscriptionInput): Promise<void> {
    const { client } = this.createClient();
    await callRazorpaySdk(() =>
      client.subscriptions.cancel(input.providerSubscriptionId, !input.immediate),
    );
  }

  async verifyWebhook(input: WebhookInput): Promise<VerifiedWebhook> {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
    if (!webhookSecret) {
      throw new ValidationError(
        "RAZORPAY_WEBHOOK_SECRET is not configured",
        undefined,
        "BILLING_NOT_CONFIGURED",
      );
    }

    const signature = getHeader(input.headers, "x-razorpay-signature");
    verifyRazorpayWebhookSignature(input.rawBody, signature, webhookSecret);

    const payload = JSON.parse(input.rawBody) as {
      event: string;
      payload?: {
        subscription?: { entity?: Record<string, unknown> };
        payment?: { entity?: Record<string, unknown> };
        refund?: { entity?: Record<string, unknown> };
      };
    };

    const eventId =
      getHeader(input.headers, "x-razorpay-event-id") ??
      crypto.createHash("sha256").update(input.rawBody).digest("hex");

    const sub = (payload.payload?.subscription?.entity ?? {}) as Record<string, unknown>;
    const pay = (payload.payload?.payment?.entity ?? {}) as Record<string, unknown>;
    const refund = (payload.payload?.refund?.entity ?? {}) as Record<string, unknown>;
    const notes = normalizeNotes(sub.notes ?? pay.notes ?? refund.notes);

    const planFallback = resolveRazorpayPlanMetadata(
      typeof sub.plan_id === "string" ? sub.plan_id : undefined,
    );
    const planCode =
      notes.planCode === "pro" || notes.planCode === "power"
        ? notes.planCode
        : planFallback.planCode;
    const billingInterval =
      notes.billingInterval === "monthly" || notes.billingInterval === "yearly"
        ? notes.billingInterval
        : planFallback.billingInterval;

    const base: VerifiedWebhook = {
      provider: "razorpay",
      eventId,
      rawEventType: payload.event,
      eventType: "ignored",
      workspaceId: notes.workspaceId,
      ownerId: notes.ownerId,
      planCode,
      billingInterval,
      providerCustomerId: typeof sub.customer_id === "string" ? sub.customer_id : undefined,
      providerSubscriptionId: typeof sub.id === "string" ? sub.id : undefined,
      currentPeriodStart:
        typeof sub.current_start === "number" ? new Date(sub.current_start * 1000) : undefined,
      currentPeriodEnd:
        typeof sub.current_end === "number" ? new Date(sub.current_end * 1000) : undefined,
    };

    if (payload.event === "subscription.activated" || payload.event === "subscription.charged") {
      const amountPaise = typeof pay.amount === "number" ? pay.amount : 0;
      const currency = typeof pay.currency === "string" ? pay.currency.toUpperCase() : "INR";
      return {
        ...base,
        eventType:
          payload.event === "subscription.activated"
            ? "subscription.activated"
            : "subscription.renewed",
        ...(typeof pay.id === "string"
          ? {
              payment: {
                providerPaymentId: pay.id,
                providerOrderId: typeof pay.order_id === "string" ? pay.order_id : null,
                amount: amountPaise / 100,
                currency,
                status: "paid",
                description: "DockMore Razorpay subscription charge",
                paidAt: new Date(),
              },
            }
          : {}),
      };
    }

    if (
      payload.event === "subscription.pending" ||
      payload.event === "subscription.halted" ||
      payload.event === "payment.failed"
    ) {
      const amountPaise = typeof pay.amount === "number" ? pay.amount : 0;
      const currency = typeof pay.currency === "string" ? pay.currency.toUpperCase() : "INR";
      return {
        ...base,
        eventType: "subscription.payment_failed",
        ...(typeof pay.id === "string"
          ? {
              payment: {
                providerPaymentId: pay.id,
                providerOrderId: typeof pay.order_id === "string" ? pay.order_id : null,
                amount: amountPaise / 100,
                currency,
                status: "failed",
                description: "DockMore Razorpay payment failed",
                paidAt: null,
              },
            }
          : {}),
      };
    }

    if (payload.event === "refund.processed" || payload.event === "payment.refunded") {
      const refundedPaise =
        typeof refund.amount === "number"
          ? refund.amount
          : typeof pay.amount_refunded === "number"
            ? pay.amount_refunded
            : typeof pay.amount === "number"
              ? pay.amount
              : 0;
      const totalPaise = typeof pay.amount === "number" ? pay.amount : refundedPaise;
      const currency =
        typeof refund.currency === "string"
          ? refund.currency.toUpperCase()
          : typeof pay.currency === "string"
            ? pay.currency.toUpperCase()
            : "INR";
      const paymentId =
        typeof refund.payment_id === "string"
          ? refund.payment_id
          : typeof pay.id === "string"
            ? pay.id
            : undefined;

      return {
        ...base,
        eventType: "payment.refunded",
        ...(paymentId
          ? {
              payment: {
                providerPaymentId: paymentId,
                providerOrderId: typeof pay.order_id === "string" ? pay.order_id : null,
                amount: refundedPaise / 100,
                currency,
                status: refundedPaise < totalPaise ? "partially_refunded" : "refunded",
                description: "DockMore Razorpay refund",
                paidAt: new Date(),
              },
            }
          : {}),
      };
    }

    if (payload.event === "subscription.cancelled") {
      return {
        ...base,
        eventType: "subscription.cancelled",
        cancelAtPeriodEnd: true,
      };
    }

    if (payload.event === "subscription.completed" || payload.event === "subscription.expired") {
      return {
        ...base,
        eventType: "subscription.expired",
      };
    }

    return base;
  }
}

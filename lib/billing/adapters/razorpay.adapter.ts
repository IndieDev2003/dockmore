import crypto from "node:crypto";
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
  WebhookInput,
} from "@/lib/billing/contracts";
import { ProviderError, ValidationError } from "@/lib/errors";

const RAZORPAY_API_BASE = "https://api.razorpay.com/v1";

function getRazorpayPlanId(
  planCode: Exclude<PlanCode, "free">,
  interval: BillingInterval,
): string {
  const keyMap: Record<string, string | undefined> = {
    "pro:monthly": process.env.RAZORPAY_PLAN_PRO_MONTHLY,
    "pro:yearly": process.env.RAZORPAY_PLAN_PRO_YEARLY,
    "power:monthly": process.env.RAZORPAY_PLAN_POWER_MONTHLY,
    "power:yearly": process.env.RAZORPAY_PLAN_POWER_YEARLY,
  };
  const planId = keyMap[`${planCode}:${interval}`]?.trim();
  if (!planId) {
    throw new ValidationError(
      `Razorpay plan ID is not configured for ${planCode} (${interval}). Configure RAZORPAY_PLAN_${planCode.toUpperCase()}_${interval.toUpperCase()}.`,
    );
  }
  return planId;
}

export function verifyRazorpayWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  webhookSecret: string,
): void {
  if (!signatureHeader) {
    throw new ValidationError("Missing x-razorpay-signature header", undefined, "INVALID_WEBHOOK");
  }
  const expected = crypto
    .createHmac("sha256", webhookSecret)
    .update(rawBody, "utf8")
    .digest("hex");

  const expectedBuf = Buffer.from(expected, "hex");
  let sigBuf: Buffer;
  try {
    sigBuf = Buffer.from(signatureHeader.trim(), "hex");
  } catch {
    throw new ValidationError("Malformed Razorpay webhook signature", undefined, "INVALID_WEBHOOK");
  }

  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    throw new ValidationError("Invalid Razorpay webhook signature", undefined, "INVALID_WEBHOOK");
  }
}

async function razorpayRequest<T>(
  path: string,
  keyId: string,
  keySecret: string,
  body?: Record<string, unknown>,
): Promise<T> {
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
  const response = await fetch(`${RAZORPAY_API_BASE}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Basic ${auth}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  const data = (await response.json().catch(() => ({}))) as {
    error?: { description?: string };
  } & T;

  if (!response.ok) {
    throw new ProviderError(data.error?.description ?? "Razorpay API request failed", {
      code: "RAZORPAY_API_ERROR",
      statusCode: response.status >= 400 && response.status < 500 ? 400 : 502,
    });
  }

  return data;
}

function getHeader(headers: Record<string, string | undefined>, name: string): string | undefined {
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return v;
  }
  return undefined;
}

export class RazorpayBillingAdapter implements BillingProvider {
  public readonly provider = "razorpay" as const;

  isConfigured(): boolean {
    return Boolean(
      process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim(),
    );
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

  async createCustomer(input: CreateCustomerInput): Promise<CustomerResult> {
    const { keyId, keySecret } = this.requireCredentials();
    const customer = await razorpayRequest<{ id: string }>("/customers", keyId, keySecret, {
      name: input.name,
      email: input.email,
      fail_existing: "0",
      notes: {
        userId: input.userId,
        workspaceId: input.workspaceId,
      },
    });
    return { providerCustomerId: customer.id };
  }

  async createCheckoutSession(input: CheckoutInput): Promise<CheckoutResult> {
    const { keyId, keySecret } = this.requireCredentials();
    const planId = getRazorpayPlanId(input.planCode, input.billingInterval);

    let customerId = input.providerCustomerId ?? undefined;
    if (!customerId) {
      const created = await this.createCustomer({
        userId: input.userId,
        workspaceId: input.workspaceId,
        email: input.email,
        name: input.name,
      });
      customerId = created.providerCustomerId;
    }

    const subscription = await razorpayRequest<{ id: string; short_url: string }>(
      "/subscriptions",
      keyId,
      keySecret,
      {
        plan_id: planId,
        customer_notify: 1,
        total_count: input.billingInterval === "yearly" ? 10 : 120,
        notes: {
          workspaceId: input.workspaceId,
          ownerId: input.userId,
          planCode: input.planCode,
          billingInterval: input.billingInterval,
        },
      },
    );

    return {
      provider: "razorpay",
      checkoutSessionId: subscription.id,
      checkoutUrl: subscription.short_url,
      providerCustomerId: customerId,
    };
  }

  async createPortalSession(input: PortalInput): Promise<PortalResult> {
    // Razorpay manages subscriptions via API/hosted subscription short_url; redirect back to DockMore billing.
    return { portalUrl: input.returnUrl };
  }

  async cancelSubscription(input: CancelSubscriptionInput): Promise<void> {
    const { keyId, keySecret } = this.requireCredentials();
    await razorpayRequest(
      `/subscriptions/${encodeURIComponent(input.providerSubscriptionId)}/cancel`,
      keyId,
      keySecret,
      { cancel_at_cycle_end: input.immediate ? 0 : 1 },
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
      };
    };

    const eventId =
      getHeader(input.headers, "x-razorpay-event-id") ??
      crypto.createHash("sha256").update(input.rawBody).digest("hex");

    const sub = (payload.payload?.subscription?.entity ?? {}) as Record<string, unknown>;
    const pay = (payload.payload?.payment?.entity ?? {}) as Record<string, unknown>;
    const notes = ((sub.notes ?? pay.notes ?? {}) as Record<string, string | undefined>);

    const planCode =
      notes.planCode === "pro" || notes.planCode === "power" ? notes.planCode : undefined;
    const billingInterval =
      notes.billingInterval === "monthly" || notes.billingInterval === "yearly"
        ? notes.billingInterval
        : undefined;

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

    if (payload.event === "subscription.pending" || payload.event === "subscription.halted" || payload.event === "payment.failed") {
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

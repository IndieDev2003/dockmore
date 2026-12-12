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

const STRIPE_API_BASE = "https://api.stripe.com/v1";
const STRIPE_TOLERANCE_SECONDS = 300;

function getStripePriceId(planCode: Exclude<PlanCode, "free">, interval: BillingInterval): string {
  const keyMap: Record<string, string | undefined> = {
    "pro:monthly": process.env.STRIPE_PRICE_PRO_MONTHLY,
    "pro:yearly": process.env.STRIPE_PRICE_PRO_YEARLY,
    "power:monthly": process.env.STRIPE_PRICE_POWER_MONTHLY,
    "power:yearly": process.env.STRIPE_PRICE_POWER_YEARLY,
  };
  const priceId = keyMap[`${planCode}:${interval}`]?.trim();
  if (!priceId) {
    throw new ValidationError(
      `Stripe price ID is not configured for ${planCode} (${interval}). Configure STRIPE_PRICE_${planCode.toUpperCase()}_${interval.toUpperCase()}.`,
    );
  }
  return priceId;
}

export function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  webhookSecret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): void {
  if (!signatureHeader) {
    throw new ValidationError("Missing stripe-signature header", undefined, "INVALID_WEBHOOK");
  }

  const parts = signatureHeader.split(",").map((p) => p.trim());
  let timestamp: number | null = null;
  const signatures: string[] = [];

  for (const part of parts) {
    const [k, v] = part.split("=");
    if (k === "t" && v) {
      const parsed = Number.parseInt(v, 10);
      if (!Number.isNaN(parsed)) timestamp = parsed;
    } else if (k === "v1" && v) {
      signatures.push(v);
    }
  }

  if (!timestamp || signatures.length === 0) {
    throw new ValidationError("Malformed stripe-signature header", undefined, "INVALID_WEBHOOK");
  }

  if (Math.abs(nowSeconds - timestamp) > STRIPE_TOLERANCE_SECONDS) {
    throw new ValidationError(
      "Stripe webhook timestamp outside tolerance window",
      undefined,
      "INVALID_WEBHOOK",
    );
  }

  const signedPayload = `${timestamp}.${rawBody}`;
  const expected = crypto
    .createHmac("sha256", webhookSecret)
    .update(signedPayload, "utf8")
    .digest("hex");
  const expectedBuf = Buffer.from(expected, "hex");

  const valid = signatures.some((sig) => {
    try {
      const sigBuf = Buffer.from(sig, "hex");
      return sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf);
    } catch {
      return false;
    }
  });

  if (!valid) {
    throw new ValidationError("Invalid Stripe webhook signature", undefined, "INVALID_WEBHOOK");
  }
}

async function stripeRequest<T>(
  path: string,
  secretKey: string,
  params?: URLSearchParams,
): Promise<T> {
  const response = await fetch(`${STRIPE_API_BASE}${path}`, {
    method: params ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      ...(params ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    ...(params ? { body: params.toString() } : {}),
  });

  const data = (await response.json().catch(() => ({}))) as {
    error?: { message?: string };
  } & T;

  if (!response.ok) {
    throw new ProviderError(data.error?.message ?? "Stripe API request failed", {
      code: "STRIPE_API_ERROR",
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

export class StripeBillingAdapter implements BillingProvider {
  public readonly provider = "stripe" as const;

  isConfigured(): boolean {
    return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
  }

  private requireSecretKey(): string {
    const key = process.env.STRIPE_SECRET_KEY?.trim();
    if (!key) {
      throw new ValidationError(
        "Stripe billing is not configured on this server (missing STRIPE_SECRET_KEY).",
        undefined,
        "BILLING_NOT_CONFIGURED",
      );
    }
    return key;
  }

  async createCustomer(input: CreateCustomerInput): Promise<CustomerResult> {
    const secretKey = this.requireSecretKey();
    const params = new URLSearchParams();
    params.set("email", input.email);
    params.set("name", input.name);
    params.set("metadata[userId]", input.userId);
    params.set("metadata[workspaceId]", input.workspaceId);

    const customer = await stripeRequest<{ id: string }>("/customers", secretKey, params);
    return { providerCustomerId: customer.id };
  }

  async createCheckoutSession(input: CheckoutInput): Promise<CheckoutResult> {
    const secretKey = this.requireSecretKey();
    const priceId = getStripePriceId(input.planCode, input.billingInterval);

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

    const params = new URLSearchParams();
    params.set("mode", "subscription");
    params.set("customer", customerId);
    params.set("line_items[0][price]", priceId);
    params.set("line_items[0][quantity]", "1");
    params.set("success_url", input.successUrl);
    params.set("cancel_url", input.cancelUrl);
    params.set("client_reference_id", input.workspaceId);
    params.set("metadata[workspaceId]", input.workspaceId);
    params.set("metadata[ownerId]", input.userId);
    params.set("metadata[planCode]", input.planCode);
    params.set("metadata[billingInterval]", input.billingInterval);
    params.set("subscription_data[metadata][workspaceId]", input.workspaceId);
    params.set("subscription_data[metadata][ownerId]", input.userId);
    params.set("subscription_data[metadata][planCode]", input.planCode);
    params.set("subscription_data[metadata][billingInterval]", input.billingInterval);

    const session = await stripeRequest<{ id: string; url: string }>(
      "/checkout/sessions",
      secretKey,
      params,
    );

    return {
      provider: "stripe",
      mode: "redirect",
      checkoutSessionId: session.id,
      checkoutUrl: session.url,
      providerCustomerId: customerId,
    };
  }

  async createPortalSession(input: PortalInput): Promise<PortalResult> {
    const secretKey = this.requireSecretKey();
    const params = new URLSearchParams();
    params.set("customer", input.providerCustomerId);
    params.set("return_url", input.returnUrl);

    const session = await stripeRequest<{ url: string }>(
      "/billing_portal/sessions",
      secretKey,
      params,
    );
    return { portalUrl: session.url };
  }

  async cancelSubscription(input: CancelSubscriptionInput): Promise<void> {
    const secretKey = this.requireSecretKey();
    if (input.immediate) {
      await fetch(
        `${STRIPE_API_BASE}/subscriptions/${encodeURIComponent(input.providerSubscriptionId)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${secretKey}` },
        },
      );
      return;
    }

    const params = new URLSearchParams();
    params.set("cancel_at_period_end", "true");
    await stripeRequest(
      `/subscriptions/${encodeURIComponent(input.providerSubscriptionId)}`,
      secretKey,
      params,
    );
  }

  async verifyWebhook(input: WebhookInput): Promise<VerifiedWebhook> {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
    if (!webhookSecret) {
      throw new ValidationError(
        "STRIPE_WEBHOOK_SECRET is not configured",
        undefined,
        "BILLING_NOT_CONFIGURED",
      );
    }

    const sig = getHeader(input.headers, "stripe-signature");
    verifyStripeWebhookSignature(input.rawBody, sig, webhookSecret);

    const payload = JSON.parse(input.rawBody) as {
      id: string;
      type: string;
      data?: { object?: Record<string, unknown> };
    };

    const obj = (payload.data?.object ?? {}) as Record<string, unknown>;
    const metadata = (obj.metadata ?? {}) as Record<string, string | undefined>;
    const workspaceId = metadata.workspaceId;
    const ownerId = metadata.ownerId;
    const planCode =
      metadata.planCode === "pro" || metadata.planCode === "power" ? metadata.planCode : undefined;
    const billingInterval =
      metadata.billingInterval === "monthly" || metadata.billingInterval === "yearly"
        ? metadata.billingInterval
        : undefined;

    const base: VerifiedWebhook = {
      provider: "stripe",
      eventId: payload.id,
      rawEventType: payload.type,
      eventType: "ignored",
      workspaceId,
      ownerId,
      planCode,
      billingInterval,
      providerCustomerId: typeof obj.customer === "string" ? obj.customer : undefined,
      providerSubscriptionId:
        typeof obj.subscription === "string"
          ? obj.subscription
          : payload.type.startsWith("customer.subscription.") && typeof obj.id === "string"
            ? obj.id
            : undefined,
    };

    if (payload.type === "checkout.session.completed") {
      return {
        ...base,
        eventType: "subscription.activated",
        workspaceId:
          workspaceId ??
          (typeof obj.client_reference_id === "string" ? obj.client_reference_id : undefined),
      };
    }

    if (
      payload.type === "customer.subscription.created" ||
      payload.type === "customer.subscription.updated"
    ) {
      const status = String(obj.status ?? "");
      const periodStart =
        typeof obj.current_period_start === "number"
          ? new Date(obj.current_period_start * 1000)
          : undefined;
      const periodEnd =
        typeof obj.current_period_end === "number"
          ? new Date(obj.current_period_end * 1000)
          : undefined;
      const cancelAtPeriodEnd = Boolean(obj.cancel_at_period_end);

      let eventType: VerifiedWebhook["eventType"] = "subscription.renewed";
      if (status === "past_due" || status === "unpaid") {
        eventType = "subscription.payment_failed";
      } else if (status === "canceled") {
        eventType = "subscription.expired";
      } else if (cancelAtPeriodEnd) {
        eventType = "subscription.cancelled";
      }

      return {
        ...base,
        eventType,
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd,
      };
    }

    if (payload.type === "customer.subscription.deleted") {
      return {
        ...base,
        eventType: "subscription.expired",
      };
    }

    if (payload.type === "invoice.paid" || payload.type === "invoice.payment_failed") {
      const paid = payload.type === "invoice.paid";
      const amountCents =
        typeof obj.amount_paid === "number"
          ? obj.amount_paid
          : typeof obj.amount_due === "number"
            ? obj.amount_due
            : 0;
      const currency = typeof obj.currency === "string" ? obj.currency.toUpperCase() : "USD";
      const subDetails = (
        obj.subscription_details as { metadata?: Record<string, string> } | undefined
      )?.metadata;

      return {
        ...base,
        workspaceId: workspaceId ?? subDetails?.workspaceId,
        ownerId: ownerId ?? subDetails?.ownerId,
        eventType: paid ? "subscription.renewed" : "subscription.payment_failed",
        payment: {
          providerPaymentId:
            typeof obj.payment_intent === "string"
              ? obj.payment_intent
              : String(obj.id ?? payload.id),
          providerOrderId: typeof obj.id === "string" ? obj.id : null,
          amount: amountCents / 100,
          currency,
          status: paid ? "paid" : "failed",
          description: paid
            ? "DockMore subscription payment"
            : "DockMore subscription payment failed",
          paidAt: paid ? new Date() : null,
        },
        invoice:
          typeof obj.id === "string"
            ? {
                providerInvoiceId: obj.id,
                invoiceNumber: typeof obj.number === "string" ? obj.number : null,
                amount: amountCents / 100,
                currency,
                status: paid ? "paid" : "open",
                hostedInvoiceUrl:
                  typeof obj.hosted_invoice_url === "string" ? obj.hosted_invoice_url : null,
                pdfUrl: typeof obj.invoice_pdf === "string" ? obj.invoice_pdf : null,
                issuedAt:
                  typeof obj.created === "number" ? new Date(obj.created * 1000) : new Date(),
              }
            : undefined,
      };
    }

    if (payload.type === "charge.refunded") {
      const amountRefunded = typeof obj.amount_refunded === "number" ? obj.amount_refunded : 0;
      const totalAmount = typeof obj.amount === "number" ? obj.amount : amountRefunded;
      const currency = typeof obj.currency === "string" ? obj.currency.toUpperCase() : "USD";

      return {
        ...base,
        eventType: "payment.refunded",
        payment: {
          providerPaymentId:
            typeof obj.payment_intent === "string"
              ? obj.payment_intent
              : String(obj.id ?? payload.id),
          amount: amountRefunded / 100,
          currency,
          status: amountRefunded < totalAmount ? "partially_refunded" : "refunded",
          description: "DockMore subscription refund",
          paidAt: new Date(),
        },
      };
    }

    return base;
  }
}

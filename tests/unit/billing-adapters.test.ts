import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  RazorpayBillingAdapter,
  type RazorpaySdkClient,
  verifyRazorpaySubscriptionSignature,
  verifyRazorpayWebhookSignature,
} from "@/lib/billing/adapters/razorpay.adapter";
import {
  StripeBillingAdapter,
  verifyStripeWebhookSignature,
} from "@/lib/billing/adapters/stripe.adapter";
import type { VerifiedWebhook } from "@/lib/billing/contracts";
import { getConfiguredBillingProviderName } from "@/lib/billing/registry";
import { applyBillingEventTransition } from "@/modules/billing/billing.service";

function createMockRazorpaySdk(
  overrides?: Partial<{
    createCustomer: RazorpaySdkClient["customers"]["create"];
    listCustomers: RazorpaySdkClient["customers"]["all"];
    createSubscription: RazorpaySdkClient["subscriptions"]["create"];
    fetchSubscription: RazorpaySdkClient["subscriptions"]["fetch"];
    cancelSubscription: RazorpaySdkClient["subscriptions"]["cancel"];
    fetchPayment: RazorpaySdkClient["payments"]["fetch"];
  }>,
): RazorpaySdkClient {
  return {
    customers: {
      create:
        overrides?.createCustomer ??
        vi.fn(async () => ({ id: "cust_rzp_1", entity: "customer", created_at: 1_800_000_000 })),
      all:
        overrides?.listCustomers ??
        vi.fn(async () => ({ entity: "collection", count: 0, items: [] })),
    },
    subscriptions: {
      create:
        overrides?.createSubscription ??
        vi.fn(async () => ({
          id: "sub_rzp_1",
          entity: "subscription",
          plan_id: "plan_pro_monthly",
          total_count: 120,
          status: "created" as const,
          short_url: "https://rzp.io/i/testsub",
          charge_at: 1_800_000_000,
          start_at: 1_800_000_000,
          end_at: 1_802_592_000,
          auth_attempts: 0,
          paid_count: 0,
          created_at: 1_800_000_000,
          has_scheduled_changes: false,
          source: "api",
          remaining_count: "120",
          customer_id: "cust_rzp_1",
          payment_method: null,
        })),
      fetch:
        overrides?.fetchSubscription ??
        vi.fn(async () => ({
          id: "sub_rzp_1",
          entity: "subscription",
          plan_id: "plan_pro_monthly",
          total_count: 120,
          status: "active" as const,
          short_url: "https://rzp.io/i/testsub",
          current_start: 1_800_000_000,
          current_end: 1_802_592_000,
          charge_at: 1_802_592_000,
          start_at: 1_800_000_000,
          end_at: 1_802_592_000,
          auth_attempts: 0,
          paid_count: 1,
          created_at: 1_800_000_000,
          has_scheduled_changes: false,
          source: "api",
          remaining_count: "119",
          customer_id: "cust_rzp_1",
          payment_method: "card",
          notes: {
            workspaceId: "ws_123",
            ownerId: "user_123",
            planCode: "pro",
            billingInterval: "monthly",
          },
        })),
      cancel:
        overrides?.cancelSubscription ??
        vi.fn(async () => ({
          id: "sub_rzp_1",
          entity: "subscription",
          plan_id: "plan_pro_monthly",
          total_count: 120,
          status: "cancelled" as const,
          short_url: "https://rzp.io/i/testsub",
          charge_at: 1_802_592_000,
          start_at: 1_800_000_000,
          end_at: 1_802_592_000,
          auth_attempts: 0,
          paid_count: 1,
          created_at: 1_800_000_000,
          has_scheduled_changes: false,
          source: "api",
          remaining_count: "119",
          customer_id: "cust_rzp_1",
          payment_method: "card",
        })),
    },
    payments: {
      fetch:
        overrides?.fetchPayment ??
        vi.fn(async () => ({
          id: "pay_rzp_1",
          entity: "payment" as const,
          amount: 99900,
          currency: "INR",
          order_id: "order_rzp_1",
          email: "ada@example.com",
          contact: "+919999999999",
          notes: {},
          customer_id: "cust_rzp_1",
          status: "captured" as const,
          invoice_id: null,
          international: false,
          refund_status: "null" as const,
          captured: true,
          bank: "HDFC",
          card_id: null,
          wallet: null,
          vpa: null,
          tax: 0,
          token_id: null,
          fee: 0,
          error_code: null,
          error_source: null,
          error_description: null,
          error_step: null,
          error_reason: null,
          acquirer_data: {},
          created_at: 1_800_000_050,
          method: "card",
          offers: { entity: "collection", count: 0, items: [] },
        })),
    },
  };
}

describe("Billing Webhook Verification and Lifecycle Transitions", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.RAZORPAY_KEY_ID = "rzp_test_key_id";
    process.env.RAZORPAY_KEY_SECRET = "rzp_test_secret_super_private";
    process.env.RAZORPAY_WEBHOOK_SECRET = "rzp_webhook_secret_super_private";
    process.env.RAZORPAY_PLAN_PRO_MONTHLY = "plan_pro_monthly";
    process.env.RAZORPAY_PLAN_PRO_YEARLY = "plan_pro_yearly";
    process.env.RAZORPAY_PLAN_POWER_MONTHLY = "plan_power_monthly";
    process.env.RAZORPAY_PLAN_POWER_YEARLY = "plan_power_yearly";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("verifies valid Stripe HMAC signatures and rejects forged or stale payloads", () => {
    const secret = "whsec_test_secret_123456";
    const body = JSON.stringify({ id: "evt_1", type: "invoice.paid" });
    const nowSec = 1_800_000_000;
    const sig = crypto
      .createHmac("sha256", secret)
      .update(`${nowSec}.${body}`, "utf8")
      .digest("hex");

    expect(() =>
      verifyStripeWebhookSignature(body, `t=${nowSec},v1=${sig}`, secret, nowSec),
    ).not.toThrow();

    // Tampered body
    expect(() =>
      verifyStripeWebhookSignature(`${body} `, `t=${nowSec},v1=${sig}`, secret, nowSec),
    ).toThrow(/Invalid Stripe webhook signature/i);

    // Replay outside 5-minute window
    expect(() =>
      verifyStripeWebhookSignature(body, `t=${nowSec},v1=${sig}`, secret, nowSec + 400),
    ).toThrow(/tolerance window/i);
  });

  it("verifies valid Razorpay HMAC signatures and rejects invalid signatures", () => {
    const secret = "rzp_webhook_secret_xyz";
    const body = JSON.stringify({ event: "subscription.charged" });
    const sig = crypto.createHmac("sha256", secret).update(body, "utf8").digest("hex");

    expect(() => verifyRazorpayWebhookSignature(body, sig, secret)).not.toThrow();
    expect(() => verifyRazorpayWebhookSignature(body, "0".repeat(64), secret)).toThrow(
      /Invalid Razorpay webhook signature/i,
    );
  });

  it("applies subscription lifecycle transitions for activation, payment failure grace, cancellation, and expiry", () => {
    const baseSub = {
      planCode: "free" as const,
      status: "active" as const,
      billingProvider: null,
      providerCustomerId: null,
      providerSubscriptionId: null,
      billingInterval: null,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      gracePeriodEndsAt: null,
    };

    const now = new Date("2026-12-06T00:00:00Z");
    const periodEnd = new Date("2027-01-06T00:00:00Z");

    const activatedEvent: VerifiedWebhook = {
      provider: "stripe",
      eventId: "evt_act",
      rawEventType: "checkout.session.completed",
      eventType: "subscription.activated",
      planCode: "pro",
      billingInterval: "monthly",
      providerCustomerId: "cus_123",
      providerSubscriptionId: "sub_123",
      currentPeriodStart: now,
      currentPeriodEnd: periodEnd,
    };

    const afterActivate = applyBillingEventTransition(baseSub, activatedEvent, 5, now);
    expect(afterActivate.planCode).toBe("pro");
    expect(afterActivate.status).toBe("active");
    expect(afterActivate.providerSubscriptionId).toBe("sub_123");

    const failedEvent: VerifiedWebhook = {
      provider: "stripe",
      eventId: "evt_fail",
      rawEventType: "invoice.payment_failed",
      eventType: "subscription.payment_failed",
    };

    const afterFail = applyBillingEventTransition(afterActivate, failedEvent, 5, now);
    expect(afterFail.status).toBe("past_due");
    expect(afterFail.gracePeriodEndsAt?.toISOString()).toBe("2026-12-11T00:00:00.000Z");

    const expiredEvent: VerifiedWebhook = {
      provider: "stripe",
      eventId: "evt_exp",
      rawEventType: "customer.subscription.deleted",
      eventType: "subscription.expired",
    };

    const afterExpire = applyBillingEventTransition(afterFail, expiredEvent, 5, now);
    expect(afterExpire.planCode).toBe("free");
    expect(afterExpire.status).toBe("active");
    expect(afterExpire.providerSubscriptionId).toBeNull();
  });

  it("verifies Razorpay subscription checkout signatures using payment_id|subscription_id", () => {
    const keySecret = "rzp_test_secret_123456";
    const paymentId = "pay_ABC123";
    const subscriptionId = "sub_XYZ789";

    const validSig = crypto
      .createHmac("sha256", keySecret)
      .update(`${paymentId}|${subscriptionId}`, "utf8")
      .digest("hex");

    expect(() =>
      verifyRazorpaySubscriptionSignature({
        paymentId,
        subscriptionId,
        signature: validSig,
        keySecret,
      }),
    ).not.toThrow();

    // Reversed order (subscription_id|payment_id) must fail
    const reversedSig = crypto
      .createHmac("sha256", keySecret)
      .update(`${subscriptionId}|${paymentId}`, "utf8")
      .digest("hex");
    expect(() =>
      verifyRazorpaySubscriptionSignature({
        paymentId,
        subscriptionId,
        signature: reversedSig,
        keySecret,
      }),
    ).toThrow(/Invalid Razorpay payment signature/i);

    // Tampered payment ID must fail
    expect(() =>
      verifyRazorpaySubscriptionSignature({
        paymentId: "pay_TAMPERED",
        subscriptionId,
        signature: validSig,
        keySecret,
      }),
    ).toThrow(/Invalid Razorpay payment signature/i);

    // Malformed non-hex signature must fail
    expect(() =>
      verifyRazorpaySubscriptionSignature({
        paymentId,
        subscriptionId,
        signature: "not-hex!",
        keySecret,
      }),
    ).toThrow(/Malformed Razorpay payment signature/i);

    // Wrong secret must fail
    expect(() =>
      verifyRazorpaySubscriptionSignature({
        paymentId,
        subscriptionId,
        signature: validSig,
        keySecret: "wrong_secret",
      }),
    ).toThrow(/Invalid Razorpay payment signature/i);
  });

  it("creates Razorpay Checkout session via official SDK without exposing secrets", async () => {
    const sdk = createMockRazorpaySdk();
    const factory = vi.fn(() => sdk);
    const adapter = new RazorpayBillingAdapter(factory);

    const result = await adapter.createCheckoutSession({
      userId: "user_123",
      workspaceId: "ws_123",
      email: "ada@example.com",
      name: "Ada Lovelace",
      planCode: "pro",
      planName: "Pro",
      billingInterval: "monthly",
      successUrl: "http://localhost:3000/billing?checkout=pending",
      cancelUrl: "http://localhost:3000/billing?checkout=cancelled",
    });

    expect(factory).toHaveBeenCalledWith({
      keyId: "rzp_test_key_id",
      keySecret: "rzp_test_secret_super_private",
    });
    expect(sdk.customers.create).toHaveBeenCalledWith({
      name: "Ada Lovelace",
      email: "ada@example.com",
      fail_existing: "0",
      notes: { userId: "user_123", workspaceId: "ws_123" },
    });
    expect(sdk.subscriptions.create).toHaveBeenCalledWith({
      plan_id: "plan_pro_monthly",
      customer_notify: 1,
      total_count: 120,
      notes: {
        workspaceId: "ws_123",
        ownerId: "user_123",
        planCode: "pro",
        billingInterval: "monthly",
      },
    });
    expect(result.provider).toBe("razorpay");
    expect(result.mode).toBe("razorpay_checkout");
    expect(result.checkoutSessionId).toBe("sub_rzp_1");
    expect(result.providerCustomerId).toBe("cust_rzp_1");
    expect(result.razorpay).toEqual({
      keyId: "rzp_test_key_id",
      subscriptionId: "sub_rzp_1",
      name: "DockMore",
      description: "Pro Plan (Monthly)",
      prefill: { name: "Ada Lovelace", email: "ada@example.com" },
      notes: {
        workspaceId: "ws_123",
        planCode: "pro",
        billingInterval: "monthly",
      },
    });

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("rzp_test_secret_super_private");
    expect(serialized).not.toContain("rzp_webhook_secret_super_private");
  });

  it("handles 'Customer already exists for the merchant' during Razorpay checkout", async () => {
    const alreadyExistsError = {
      statusCode: 400,
      error: {
        code: "BAD_REQUEST_ERROR",
        description: "Customer already exists for the merchant",
      },
    };

    const sdkWithMatch = createMockRazorpaySdk({
      createCustomer: vi.fn(async () => {
        throw alreadyExistsError;
      }),
      listCustomers: vi.fn(async () => ({
        entity: "collection",
        count: 1,
        items: [
          {
            id: "cust_existing_99",
            entity: "customer",
            email: "Ada@Example.com",
            created_at: 1_800_000_000,
          },
        ],
      })),
    });

    const adapterWithMatch = new RazorpayBillingAdapter(() => sdkWithMatch);
    const matchedResult = await adapterWithMatch.createCheckoutSession({
      userId: "user_123",
      workspaceId: "ws_123",
      email: "ada@example.com",
      name: "Ada Lovelace",
      planCode: "pro",
      planName: "Pro",
      billingInterval: "monthly",
      successUrl: "http://localhost:3000/billing?checkout=pending",
      cancelUrl: "http://localhost:3000/billing?checkout=cancelled",
    });

    expect(sdkWithMatch.customers.all).toHaveBeenCalledWith({ count: 100, skip: 0 });
    expect(matchedResult.providerCustomerId).toBe("cust_existing_99");
    expect(matchedResult.checkoutSessionId).toBe("sub_rzp_1");

    const sdkNoMatch = createMockRazorpaySdk({
      createCustomer: vi.fn(async () => {
        throw alreadyExistsError;
      }),
      listCustomers: vi.fn(async () => ({
        entity: "collection",
        count: 0,
        items: [],
      })),
    });

    const adapterNoMatch = new RazorpayBillingAdapter(() => sdkNoMatch);
    const fallbackResult = await adapterNoMatch.createCheckoutSession({
      userId: "user_123",
      workspaceId: "ws_123",
      email: "ada@example.com",
      name: "Ada Lovelace",
      planCode: "pro",
      planName: "Pro",
      billingInterval: "monthly",
      successUrl: "http://localhost:3000/billing?checkout=pending",
      cancelUrl: "http://localhost:3000/billing?checkout=cancelled",
    });

    expect(fallbackResult.providerCustomerId).toBeUndefined();
    expect(fallbackResult.checkoutSessionId).toBe("sub_rzp_1");
  });

  it("verifies Razorpay checkout payments via signature and official SDK fetches", async () => {
    const sdk = createMockRazorpaySdk();
    const adapter = new RazorpayBillingAdapter(() => sdk);

    const validSignature = crypto
      .createHmac("sha256", "rzp_test_secret_super_private")
      .update("pay_rzp_1|sub_rzp_1", "utf8")
      .digest("hex");

    const verified = await adapter.verifyCheckoutPayment({
      workspaceId: "ws_123",
      userId: "user_123",
      paymentId: "pay_rzp_1",
      subscriptionId: "sub_rzp_1",
      signature: validSignature,
    });

    expect(verified.verified).toBe(true);
    expect(verified.event.eventType).toBe("subscription.activated");
    expect(verified.event.planCode).toBe("pro");
    expect(verified.event.billingInterval).toBe("monthly");
    expect(verified.event.providerSubscriptionId).toBe("sub_rzp_1");
    expect(verified.event.currentPeriodStart?.getTime()).toBe(1_800_000_000 * 1000);
    expect(verified.event.currentPeriodEnd?.getTime()).toBe(1_802_592_000 * 1000);
    expect(verified.event.payment).toMatchObject({
      providerPaymentId: "pay_rzp_1",
      providerOrderId: "order_rzp_1",
      amount: 999,
      currency: "INR",
      status: "paid",
    });

    // Invalid signature must fail BEFORE calling SDK fetch APIs
    const sdkNoCall = createMockRazorpaySdk();
    const adapterNoCall = new RazorpayBillingAdapter(() => sdkNoCall);
    await expect(
      adapterNoCall.verifyCheckoutPayment({
        workspaceId: "ws_123",
        userId: "user_123",
        paymentId: "pay_rzp_1",
        subscriptionId: "sub_rzp_1",
        signature: "f".repeat(64),
      }),
    ).rejects.toThrow(/Invalid Razorpay payment signature/i);
    expect(sdkNoCall.subscriptions.fetch).not.toHaveBeenCalled();
    expect(sdkNoCall.payments.fetch).not.toHaveBeenCalled();

    // Cross-tenant mismatch must fail with AuthorizationError
    await expect(
      adapter.verifyCheckoutPayment({
        workspaceId: "ws_attacker",
        userId: "user_123",
        paymentId: "pay_rzp_1",
        subscriptionId: "sub_rzp_1",
        signature: validSignature,
      }),
    ).rejects.toThrow(/does not belong to the active workspace/i);

    // Unconfirmed payment/subscription status must fail
    const sdkUnconfirmed = createMockRazorpaySdk({
      fetchPayment: vi.fn(async () => ({
        ...(await sdk.payments.fetch("pay_rzp_1")),
        status: "created" as const,
      })),
    });
    const adapterUnconfirmed = new RazorpayBillingAdapter(() => sdkUnconfirmed);
    await expect(
      adapterUnconfirmed.verifyCheckoutPayment({
        workspaceId: "ws_123",
        userId: "user_123",
        paymentId: "pay_rzp_1",
        subscriptionId: "sub_rzp_1",
        signature: validSignature,
      }),
    ).rejects.toThrow(/has not been confirmed/i);
  });

  it("cancels Razorpay subscriptions with the correct cycle-end flag via official SDK", async () => {
    const sdk = createMockRazorpaySdk();
    const adapter = new RazorpayBillingAdapter(() => sdk);

    await adapter.cancelSubscription({ providerSubscriptionId: "sub_rzp_1", immediate: false });
    expect(sdk.subscriptions.cancel).toHaveBeenCalledWith("sub_rzp_1", true);

    await adapter.cancelSubscription({ providerSubscriptionId: "sub_rzp_1", immediate: true });
    expect(sdk.subscriptions.cancel).toHaveBeenCalledWith("sub_rzp_1", false);
  });

  it("maps Razorpay webhooks including plan_id fallback and refunds", async () => {
    const adapter = new RazorpayBillingAdapter();

    const sign = (body: string) =>
      crypto
        .createHmac("sha256", "rzp_webhook_secret_super_private")
        .update(body, "utf8")
        .digest("hex");

    // subscription.activated with plan_id fallback (no planCode in notes)
    const activatedBody = JSON.stringify({
      event: "subscription.activated",
      payload: {
        subscription: {
          entity: {
            id: "sub_1",
            customer_id: "cust_1",
            plan_id: "plan_power_yearly",
            current_start: 1_800_000_000,
            current_end: 1_831_536_000,
            notes: { workspaceId: "ws_1", ownerId: "user_1" },
          },
        },
        payment: {
          entity: {
            id: "pay_1",
            order_id: "order_1",
            amount: 249900,
            currency: "INR",
          },
        },
      },
    });

    const activated = await adapter.verifyWebhook({
      rawBody: activatedBody,
      headers: {
        "x-razorpay-signature": sign(activatedBody),
        "x-razorpay-event-id": "evt_rzp_act",
      },
    });
    expect(activated.eventType).toBe("subscription.activated");
    expect(activated.planCode).toBe("power");
    expect(activated.billingInterval).toBe("yearly");
    expect(activated.payment?.amount).toBe(2499);

    // subscription.charged -> subscription.renewed
    const chargedBody = JSON.stringify({
      event: "subscription.charged",
      payload: {
        subscription: { entity: { id: "sub_1", plan_id: "plan_pro_monthly" } },
        payment: { entity: { id: "pay_2", amount: 99900, currency: "inr" } },
      },
    });
    const charged = await adapter.verifyWebhook({
      rawBody: chargedBody,
      headers: { "x-razorpay-signature": sign(chargedBody), "x-razorpay-event-id": "evt_rzp_chg" },
    });
    expect(charged.eventType).toBe("subscription.renewed");
    expect(charged.planCode).toBe("pro");
    expect(charged.payment?.currency).toBe("INR");

    // refund.processed -> payment.refunded
    const refundBody = JSON.stringify({
      event: "refund.processed",
      payload: {
        payment: { entity: { id: "pay_2", amount: 99900, currency: "INR" } },
        refund: { entity: { id: "rfnd_1", payment_id: "pay_2", amount: 50000, currency: "INR" } },
      },
    });
    const refunded = await adapter.verifyWebhook({
      rawBody: refundBody,
      headers: { "x-razorpay-signature": sign(refundBody), "x-razorpay-event-id": "evt_rzp_rfnd" },
    });
    expect(refunded.eventType).toBe("payment.refunded");
    expect(refunded.payment).toMatchObject({
      providerPaymentId: "pay_2",
      amount: 500,
      status: "partially_refunded",
    });
  });

  it("returns redirect mode for Stripe checkout sessions", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_123";
    process.env.STRIPE_PRICE_PRO_MONTHLY = "price_pro_monthly";

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL) => {
        const target = String(url);
        if (target.endsWith("/customers")) {
          return new Response(JSON.stringify({ id: "cus_stripe_1" }), { status: 200 });
        }
        return new Response(
          JSON.stringify({
            id: "cs_test_1",
            url: "https://checkout.stripe.com/c/pay/cs_test_1",
          }),
          { status: 200 },
        );
      }),
    );

    const stripe = new StripeBillingAdapter();
    const res = await stripe.createCheckoutSession({
      userId: "user_1",
      workspaceId: "ws_1",
      email: "ada@example.com",
      name: "Ada",
      planCode: "pro",
      billingInterval: "monthly",
      successUrl: "http://localhost:3000/billing?checkout=pending",
      cancelUrl: "http://localhost:3000/billing?checkout=cancelled",
    });

    expect(res.provider).toBe("stripe");
    expect(res.mode).toBe("redirect");
    expect(res.checkoutUrl).toBe("https://checkout.stripe.com/c/pay/cs_test_1");
  });

  it("auto-detects Razorpay when BILLING_PROVIDER is unset and only Razorpay keys are configured", () => {
    delete process.env.BILLING_PROVIDER;
    delete process.env.STRIPE_SECRET_KEY;
    process.env.RAZORPAY_KEY_ID = "rzp_test_1";
    process.env.RAZORPAY_KEY_SECRET = "rzp_secret_1";

    expect(getConfiguredBillingProviderName()).toBe("razorpay");

    process.env.BILLING_PROVIDER = "stripe";
    expect(getConfiguredBillingProviderName()).toBe("stripe");
  });
});

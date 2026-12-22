import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  generatePayuCommandHash,
  generatePayuPaymentHash,
  PayuBillingAdapter,
  verifyPayuReverseHash,
} from "@/lib/billing/adapters/payu.adapter";
import {
  StripeBillingAdapter,
  verifyStripeWebhookSignature,
} from "@/lib/billing/adapters/stripe.adapter";
import type { VerifiedWebhook } from "@/lib/billing/contracts";
import { getConfiguredBillingProviderName } from "@/lib/billing/registry";
import { applyBillingEventTransition } from "@/modules/billing/billing.service";

function computeReverseHash(params: {
  salt: string;
  status: string;
  udf1?: string;
  udf2?: string;
  udf3?: string;
  udf4?: string;
  udf5?: string;
  email: string;
  firstname: string;
  productinfo: string;
  amount: string;
  txnid: string;
  key: string;
  additionalCharges?: string;
}): string {
  const parts = [
    params.salt,
    params.status,
    "",
    "",
    "",
    "",
    "",
    params.udf5 ?? "",
    params.udf4 ?? "",
    params.udf3 ?? "",
    params.udf2 ?? "",
    params.udf1 ?? "",
    params.email,
    params.firstname,
    params.productinfo,
    params.amount,
    params.txnid,
    params.key,
  ];
  if (params.additionalCharges) {
    parts.unshift(params.additionalCharges);
  }
  return crypto.createHash("sha512").update(parts.join("|"), "utf8").digest("hex").toLowerCase();
}

describe("Billing Webhook Verification and Lifecycle Transitions", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.PAYU_MERCHANT_KEY = "payu_test_key";
    process.env.PAYU_MERCHANT_SALT = "payu_test_salt_super_private";
    process.env.PAYU_ENV = "test";
    process.env.PAYU_CURRENCY = "INR";
    process.env.PAYU_WEBHOOK_SECRET = "payu_webhook_secret_super_private";
    process.env.PAYU_AMOUNT_PRO_MONTHLY = "999";
    process.env.PAYU_AMOUNT_POWER_YEARLY = "24999";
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

    expect(() =>
      verifyStripeWebhookSignature(`${body} `, `t=${nowSec},v1=${sig}`, secret, nowSec),
    ).toThrow(/Invalid Stripe webhook signature/i);

    expect(() =>
      verifyStripeWebhookSignature(body, `t=${nowSec},v1=${sig}`, secret, nowSec + 400),
    ).toThrow(/tolerance window/i);
  });

  it("generates PayU SHA-512 payment hash and verifies standard + additionalCharges reverse hashes", () => {
    const paymentHash = generatePayuPaymentHash({
      key: "payu_test_key",
      txnid: "dm_abc123",
      amount: "999.00",
      productinfo: "DockMore Pro (Monthly)",
      firstname: "Ada",
      email: "ada@example.com",
      udf1: "ws_1",
      udf2: "user_1",
      udf3: "pro",
      udf4: "monthly",
      udf5: "",
      salt: "payu_test_salt_super_private",
    });
    expect(paymentHash).toMatch(/^[0-9a-f]{128}$/);

    const baseReverse = {
      salt: "payu_test_salt_super_private",
      status: "success",
      udf1: "ws_1",
      udf2: "user_1",
      udf3: "pro",
      udf4: "monthly",
      udf5: "",
      email: "ada@example.com",
      firstname: "Ada",
      productinfo: "DockMore Pro (Monthly)",
      amount: "999.00",
      txnid: "dm_abc123",
      key: "payu_test_key",
    };

    const validHash = computeReverseHash(baseReverse);
    expect(() =>
      verifyPayuReverseHash({
        ...baseReverse,
        expectedKey: "payu_test_key",
        receivedHash: validHash,
      }),
    ).not.toThrow();

    const withChargesHash = computeReverseHash({ ...baseReverse, additionalCharges: "15.00" });
    expect(() =>
      verifyPayuReverseHash({
        ...baseReverse,
        additionalCharges: "15.00",
        expectedKey: "payu_test_key",
        receivedHash: withChargesHash,
      }),
    ).not.toThrow();

    // Reject forged hash
    expect(() =>
      verifyPayuReverseHash({
        ...baseReverse,
        expectedKey: "payu_test_key",
        receivedHash: "0".repeat(128),
      }),
    ).toThrow(/Invalid PayU hash signature/i);

    // Reject malformed hash
    expect(() =>
      verifyPayuReverseHash({
        ...baseReverse,
        expectedKey: "payu_test_key",
        receivedHash: "not-a-sha512",
      }),
    ).toThrow(/Malformed PayU SHA-512 hash signature/i);

    // Reject merchant key mismatch
    expect(() =>
      verifyPayuReverseHash({
        ...baseReverse,
        key: "attacker_key",
        expectedKey: "payu_test_key",
        receivedHash: validHash,
      }),
    ).toThrow(/PayU merchant key mismatch/i);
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

  it("creates PayU hosted form checkout session without exposing merchant salt", async () => {
    const adapter = new PayuBillingAdapter();
    const res = await adapter.createCheckoutSession({
      userId: "user_123",
      workspaceId: "ws_123",
      email: "ada@example.com",
      name: "Ada Lovelace",
      planCode: "pro",
      planName: "Pro",
      billingInterval: "monthly",
      amount: 12,
      currency: "USD",
      callbackUrl: "http://localhost:3000/api/v1/billing/payu/callback",
      successUrl: "http://localhost:3000/billing?checkout=pending",
      cancelUrl: "http://localhost:3000/billing?checkout=cancelled",
    });

    expect(res.provider).toBe("payu");
    expect(res.mode).toBe("payu_form_post");
    expect(res.payu?.actionUrl).toBe("https://test.payu.in/_payment");
    expect(res.payu?.fields.key).toBe("payu_test_key");
    expect(res.payu?.fields.amount).toBe("999.00"); // PAYU_AMOUNT_PRO_MONTHLY override
    expect(res.payu?.fields.udf1).toBe("ws_123");
    expect(res.payu?.fields.udf2).toBe("user_123");
    expect(res.payu?.fields.udf3).toBe("pro");
    expect(res.payu?.fields.udf4).toBe("monthly");
    expect(res.payu?.fields.surl).toBe("http://localhost:3000/api/v1/billing/payu/callback");
    expect(res.payu?.fields.furl).toBe("http://localhost:3000/api/v1/billing/payu/callback");
    expect(res.payu?.fields.hash).toMatch(/^[0-9a-f]{128}$/);

    const serialized = JSON.stringify(res);
    expect(serialized).not.toContain("payu_test_salt_super_private");
    expect(serialized).not.toContain("payu_webhook_secret_super_private");
  });

  it("verifies PayU checkout payment via S2S verify_payment API and rejects mismatches", async () => {
    const txnid = "dm_verify_12345";
    const baseTxn = {
      mihpayid: "403993715529111111",
      txnid,
      amt: "999.00",
      productinfo: "DockMore Pro (Monthly)",
      firstname: "Ada",
      email: "ada@example.com",
      udf1: "ws_123",
      udf2: "user_123",
      udf3: "pro",
      udf4: "monthly",
      udf5: "",
      status: "success",
      originalCurrency: "INR",
    };

    const validReverseHash = computeReverseHash({
      salt: "payu_test_salt_super_private",
      ...baseTxn,
      amount: baseTxn.amt,
      key: "payu_test_key",
    });

    const mockFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const bodyStr = String(init?.body ?? "");
      const params = new URLSearchParams(bodyStr);
      expect(params.get("command")).toBe("verify_payment");
      expect(params.get("var1")).toBe(txnid);
      expect(params.get("hash")).toBe(
        generatePayuCommandHash({
          key: "payu_test_key",
          command: "verify_payment",
          var1: txnid,
          salt: "payu_test_salt_super_private",
        }),
      );
      return new Response(
        JSON.stringify({
          status: 1,
          msg: "1 out of 1 Transactions Fetched Successfully",
          transaction_details: { [txnid]: baseTxn },
        }),
        { status: 200 },
      );
    });

    const adapter = new PayuBillingAdapter(mockFetch as unknown as typeof fetch);
    const verified = await adapter.verifyCheckoutPayment({
      workspaceId: "ws_123",
      userId: "user_123",
      paymentId: "403993715529111111",
      subscriptionId: txnid,
      signature: validReverseHash,
    });

    expect(verified.verified).toBe(true);
    expect(verified.event.eventType).toBe("subscription.activated");
    expect(verified.event.planCode).toBe("pro");
    expect(verified.event.billingInterval).toBe("monthly");
    expect(verified.event.payment).toMatchObject({
      providerPaymentId: "403993715529111111",
      providerOrderId: txnid,
      amount: 999,
      currency: "INR",
      status: "paid",
    });

    // Cross-tenant mismatch
    await expect(
      adapter.verifyCheckoutPayment({
        workspaceId: "ws_attacker",
        userId: "user_123",
        paymentId: "403993715529111111",
        subscriptionId: txnid,
        signature: validReverseHash,
      }),
    ).rejects.toThrow(/does not belong to the active workspace/i);

    // Forged signature
    await expect(
      adapter.verifyCheckoutPayment({
        workspaceId: "ws_123",
        userId: "user_123",
        paymentId: "403993715529111111",
        subscriptionId: txnid,
        signature: "f".repeat(128),
      }),
    ).rejects.toThrow(/Invalid PayU hash signature/i);

    // Pending/failure status rejected
    const failedFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            status: 1,
            transaction_details: {
              [txnid]: { ...baseTxn, status: "failure", errorMessage: "Bank declined" },
            },
          }),
          { status: 200 },
        ),
    );
    const failedAdapter = new PayuBillingAdapter(failedFetch as unknown as typeof fetch);
    await expect(
      failedAdapter.verifyCheckoutPayment({
        workspaceId: "ws_123",
        userId: "user_123",
        paymentId: "403993715529111111",
        subscriptionId: txnid,
        signature: "",
      }),
    ).rejects.toThrow(/Bank declined/i);
  });

  it("maps PayU form-urlencoded and JSON webhooks including success, failure, refund, cancelled, and expired", async () => {
    const adapter = new PayuBillingAdapter();

    const makeFields = (overrides: Record<string, string>) => {
      const fields = {
        key: "payu_test_key",
        txnid: "dm_wh_1",
        mihpayid: "mih_1",
        amount: "999.00",
        productinfo: "DockMore Pro (Monthly)",
        firstname: "Ada",
        email: "ada@example.com",
        status: "success",
        udf1: "ws_1",
        udf2: "user_1",
        udf3: "pro",
        udf4: "monthly",
        udf5: "",
        ...overrides,
      };
      const hash = computeReverseHash({
        salt: "payu_test_salt_super_private",
        ...fields,
      });
      return { ...fields, hash };
    };

    // form-urlencoded success
    const successBody = new URLSearchParams(makeFields({ status: "success" })).toString();
    const success = await adapter.verifyWebhook({
      rawBody: successBody,
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });
    expect(success.eventType).toBe("subscription.activated");
    expect(success.planCode).toBe("pro");
    expect(success.payment?.amount).toBe(999);

    // JSON renewal
    const renewalBody = JSON.stringify({
      ...makeFields({ status: "success", txnid: "dm_wh_2" }),
      event: "subscription.charged",
    });
    const renewal = await adapter.verifyWebhook({
      rawBody: renewalBody,
      headers: { "content-type": "application/json" },
    });
    expect(renewal.eventType).toBe("subscription.renewed");

    // failure
    const failedBody = new URLSearchParams(makeFields({ status: "failure" })).toString();
    const failed = await adapter.verifyWebhook({
      rawBody: failedBody,
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });
    expect(failed.eventType).toBe("subscription.payment_failed");

    // partial refund
    const refundBody = JSON.stringify({
      ...makeFields({ status: "refunded", amount: "999.00" }),
      refund_amount: "500.00",
    });
    const refunded = await adapter.verifyWebhook({
      rawBody: refundBody,
      headers: { "content-type": "application/json" },
    });
    expect(refunded.eventType).toBe("payment.refunded");
    expect(refunded.payment).toMatchObject({
      amount: 500,
      status: "partially_refunded",
    });

    // cancelled
    const cancelBody = new URLSearchParams(makeFields({ status: "usercancelled" })).toString();
    const cancelled = await adapter.verifyWebhook({
      rawBody: cancelBody,
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });
    expect(cancelled.eventType).toBe("subscription.cancelled");

    // expired
    const expiredBody = JSON.stringify(makeFields({ status: "expired" }));
    const expired = await adapter.verifyWebhook({
      rawBody: expiredBody,
      headers: { "content-type": "application/json" },
    });
    expect(expired.eventType).toBe("subscription.expired");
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

  it("auto-detects PayU when BILLING_PROVIDER is unset and only PayU keys are configured", () => {
    delete process.env.BILLING_PROVIDER;
    delete process.env.STRIPE_SECRET_KEY;
    process.env.PAYU_MERCHANT_KEY = "payu_key_1";
    process.env.PAYU_MERCHANT_SALT = "payu_salt_1";

    expect(getConfiguredBillingProviderName()).toBe("payu");

    process.env.BILLING_PROVIDER = "stripe";
    expect(getConfiguredBillingProviderName()).toBe("stripe");
  });
});

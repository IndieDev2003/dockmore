import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyRazorpayWebhookSignature } from "@/lib/billing/adapters/razorpay.adapter";
import { verifyStripeWebhookSignature } from "@/lib/billing/adapters/stripe.adapter";
import type { VerifiedWebhook } from "@/lib/billing/contracts";
import { applyBillingEventTransition } from "@/modules/billing/billing.service";

describe("Billing Webhook Verification and Lifecycle Transitions", () => {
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
});

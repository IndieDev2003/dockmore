import { describe, expect, it } from "vitest";
import { getDefaultPlan, listDefaultPlans } from "@/config/plans";
import {
  getBillingPeriodBounds,
  resolveEffectivePlanCode,
} from "@/modules/entitlements/entitlement.service";

describe("Subscription Plans and Entitlements", () => {
  it("provides centralized configurable defaults for free, pro, and power plans", () => {
    const plans = listDefaultPlans();
    expect(plans.map((p) => p.code)).toEqual(["free", "pro", "power"]);

    const free = getDefaultPlan("free");
    const pro = getDefaultPlan("pro");
    const power = getDefaultPlan("power");

    expect(free.monthlyPrice).toBe(0);
    expect(pro.limits.maxConnections).toBeGreaterThan(free.limits.maxConnections);
    expect(power.limits.scheduledSyncEnabled).toBe(true);
    expect(free.limits.advancedSearchEnabled).toBe(false);
    expect(pro.limits.advancedSearchEnabled).toBe(true);
  });

  it("resolves active, grace-period past_due, paid-through cancelled, and expired states", () => {
    const now = new Date("2026-12-10T00:00:00Z");

    expect(
      resolveEffectivePlanCode(
        {
          planCode: "pro",
          status: "active",
          currentPeriodEnd: new Date("2026-12-30T00:00:00Z"),
          gracePeriodEndsAt: null,
        },
        now,
      ),
    ).toEqual({ effectivePlanCode: "pro", inGracePeriod: false });

    // Within grace period -> retains paid plan with inGracePeriod flag
    expect(
      resolveEffectivePlanCode(
        {
          planCode: "pro",
          status: "past_due",
          currentPeriodEnd: new Date("2026-12-08T00:00:00Z"),
          gracePeriodEndsAt: new Date("2026-12-13T00:00:00Z"),
        },
        now,
      ),
    ).toEqual({ effectivePlanCode: "pro", inGracePeriod: true });

    // Past grace period -> falls back to free without deleting user data
    expect(
      resolveEffectivePlanCode(
        {
          planCode: "pro",
          status: "past_due",
          currentPeriodEnd: new Date("2026-12-01T00:00:00Z"),
          gracePeriodEndsAt: new Date("2026-12-06T00:00:00Z"),
        },
        now,
      ),
    ).toEqual({ effectivePlanCode: "free", inGracePeriod: false });

    // Cancelled but paid through end of period -> respects paid-through access
    expect(
      resolveEffectivePlanCode(
        {
          planCode: "power",
          status: "cancelled",
          currentPeriodEnd: new Date("2026-12-20T00:00:00Z"),
          gracePeriodEndsAt: null,
        },
        now,
      ),
    ).toEqual({ effectivePlanCode: "power", inGracePeriod: false });

    // Cancelled past period end -> falls back to free
    expect(
      resolveEffectivePlanCode(
        {
          planCode: "power",
          status: "cancelled",
          currentPeriodEnd: new Date("2026-12-05T00:00:00Z"),
          gracePeriodEndsAt: null,
        },
        now,
      ),
    ).toEqual({ effectivePlanCode: "free", inGracePeriod: false });
  });

  it("computes UTC calendar month period bounds when subscription period is absent", () => {
    const now = new Date("2026-12-15T12:00:00Z");
    const { periodStart, periodEnd } = getBillingPeriodBounds(null, now);
    expect(periodStart.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(periodEnd.toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});

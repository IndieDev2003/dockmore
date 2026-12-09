import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { VerifiedWebhook } from "@/lib/billing/contracts";
import { decryptCredentials, encryptCredentials } from "@/lib/crypto/encryption";
import { checkRateLimit, resetMemoryRateLimits } from "@/lib/security/rate-limit";
import {
  extractTableOfContents,
  injectHeadingIds,
  sanitizeRichHtml,
} from "@/lib/security/sanitize";
import { applyBillingEventTransition } from "@/modules/billing/billing.service";
import { buildConnectionAad } from "@/modules/connections/connection.service";

describe("Core Hot-Path Performance Ceilings", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.CREDENTIAL_ENCRYPTION_KEY = "c".repeat(64);
    process.env.CREDENTIAL_KEY_VERSION = "v1";
    resetMemoryRateLimits();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("encrypts and decrypts 100 credential envelopes under 500ms", () => {
    const aad = buildConnectionAad("ws-perf", "conn-perf");
    const started = performance.now();

    for (let i = 0; i < 100; i += 1) {
      const sealed = encryptCredentials(
        { accessKeyId: `AKIA_${i}`, secretAccessKey: `SECRET_${i}` },
        aad,
      );
      const opened = decryptCredentials(sealed, aad);
      expect(opened.accessKeyId).toBe(`AKIA_${i}`);
    }

    const elapsedMs = performance.now() - started;
    expect(elapsedMs).toBeLessThan(500);
  });

  it("sanitizes HTML, injects heading IDs, and extracts TOC across 50 articles under 500ms", () => {
    const sampleHtml = Array.from(
      { length: 12 },
      (_, idx) =>
        `<h2>Section ${idx}</h2><p>DockMore connects S3, R2, and Drive safely.</p><ul><li>Item ${idx}</li></ul>`,
    ).join("");

    const started = performance.now();
    for (let i = 0; i < 50; i += 1) {
      const clean = injectHeadingIds(sanitizeRichHtml(sampleHtml));
      const toc = extractTableOfContents(clean);
      expect(toc.length).toBe(12);
    }

    const elapsedMs = performance.now() - started;
    expect(elapsedMs).toBeLessThan(500);
  });

  it("evaluates 500 in-memory rate-limit checks and 200 billing transitions cleanly", async () => {
    const rlStart = performance.now();
    for (let i = 0; i < 500; i += 1) {
      await checkRateLimit(`perf-key-${i % 10}`, { limit: 1000, windowSeconds: 60 });
    }
    expect(performance.now() - rlStart).toBeLessThan(250);

    const billingStart = performance.now();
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
    const event: VerifiedWebhook = {
      provider: "stripe",
      eventId: "evt_perf",
      rawEventType: "checkout.session.completed",
      eventType: "subscription.activated",
      planCode: "pro",
      billingInterval: "monthly",
    };

    for (let i = 0; i < 200; i += 1) {
      const next = applyBillingEventTransition(baseSub, event);
      expect(next.planCode).toBe("pro");
    }
    expect(performance.now() - billingStart).toBeLessThan(100);
  });
});

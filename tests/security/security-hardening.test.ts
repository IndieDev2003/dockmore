import crypto from "node:crypto";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import robots from "@/app/robots";
import { getEnabledAuthOAuthProviders } from "@/lib/auth/oauth-config";
import { buildBetterAuthStorageOAuthConfigs } from "@/lib/auth/storage-oauth";
import { isBetterAuthStorageProviderId } from "@/lib/auth/storage-oauth-providers";
import { assertAdminPermission } from "@/lib/authorization/tenant";
import {
  RazorpayBillingAdapter,
  verifyRazorpaySubscriptionSignature,
  verifyRazorpayWebhookSignature,
} from "@/lib/billing/adapters/razorpay.adapter";
import { verifyStripeWebhookSignature } from "@/lib/billing/adapters/stripe.adapter";
import { decryptCredentials, encryptCredentials } from "@/lib/crypto/encryption";
import { logger } from "@/lib/logger";
import { checkRateLimit, resetMemoryRateLimits } from "@/lib/security/rate-limit";
import { sanitizeRichHtml } from "@/lib/security/sanitize";
import { validateExternalS3Endpoint } from "@/lib/security/ssrf";
import { buildPageMetadata, isPrivatePath } from "@/lib/seo/metadata";
import { DEFAULT_AI_PROMPTS } from "@/modules/ai/prompts";
import {
  applyBillingEventTransition,
  detectBillingAnomalies,
} from "@/modules/billing/billing.service";
import { buildConnectionAad } from "@/modules/connections/connection.service";
import { resolveEffectivePlanCode } from "@/modules/entitlements/entitlement.service";
import { executeTransferWithAdapters } from "@/modules/transfers/transfer.service";
import { BoxAdapter } from "@/providers/box/box.adapter";
import type { StorageProviderAdapter } from "@/providers/contracts/storage-provider";
import { DropboxAdapter } from "@/providers/dropbox/dropbox.adapter";
import { generatePkcePair } from "@/providers/google-drive/google-drive.adapter";
import { OneDriveAdapter } from "@/providers/onedrive/onedrive.adapter";

describe("Security Hardening Verification Suite", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.CREDENTIAL_ENCRYPTION_KEY = "b".repeat(64);
    process.env.CREDENTIAL_KEY_VERSION = "v1";
    resetMemoryRateLimits();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("1. enforces cross-tenant credential AAD isolation", () => {
    const aadTenantA = buildConnectionAad("ws-tenant-a", "conn-1");
    const aadTenantB = buildConnectionAad("ws-tenant-b", "conn-1");

    const ciphertext = encryptCredentials(
      { accessKeyId: "AKIA_SECRET_KEY", secretAccessKey: "TOP_SECRET" },
      aadTenantA,
    );

    expect(() => decryptCredentials(ciphertext, aadTenantB)).toThrow(/Failed to decrypt/i);
  });

  it("2. blocks unauthorized users and cross-role admin privilege escalation", () => {
    expect(() => assertAdminPermission({ role: "user" }, "overview")).toThrow(
      /Administrator privileges required/i,
    );
    expect(() => assertAdminPermission({ role: "content_admin" }, "system_settings")).toThrow(
      /lacks permission/i,
    );
    expect(() => assertAdminPermission({ role: "support_admin" }, "plan_management")).toThrow(
      /lacks permission/i,
    );
    expect(() => assertAdminPermission({ role: "billing_admin" }, "ai_tools")).toThrow(
      /lacks permission/i,
    );
  });

  it("3. prevents subscription spoofing and detects billing anomalies", () => {
    const expiredSub = resolveEffectivePlanCode(
      {
        planCode: "power",
        status: "expired",
        currentPeriodEnd: new Date("2026-01-01T00:00:00Z"),
        gracePeriodEndsAt: null,
      },
      new Date("2026-02-01T00:00:00Z"),
    );
    expect(expiredSub.effectivePlanCode).toBe("free");

    const ignoredEvent = applyBillingEventTransition(
      {
        planCode: "free",
        status: "active",
        billingProvider: null,
        providerCustomerId: null,
        providerSubscriptionId: null,
        billingInterval: null,
        currentPeriodStart: null,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        gracePeriodEndsAt: null,
      },
      {
        provider: "stripe",
        eventId: "evt_ignored",
        rawEventType: "unknown.event",
        eventType: "ignored",
        planCode: "power",
      },
    );
    expect(ignoredEvent.planCode).toBe("free");

    const anomalies = detectBillingAnomalies({
      failedWebhookCount: 2,
      subscriptions: [
        { workspaceId: "ws-1", planCode: "free", status: "active" },
        {
          workspaceId: "ws-2",
          planCode: "pro",
          status: "past_due",
          gracePeriodEndsAt: new Date("2026-01-01T00:00:00Z"),
        },
      ],
      recentPaidWorkspaceIds: new Set(["ws-1"]),
      now: new Date("2026-02-01T00:00:00Z"),
    });
    expect(anomalies.failedWebhookCount).toBe(2);
    expect(anomalies.mismatchedPaidWorkspaces).toBe(1);
    expect(anomalies.stalePastDueCount).toBe(1);
  });

  it("4. redacts credentials, tokens, and API keys from logs", () => {
    const redacted = logger.redact({
      accessKeyId: "AKIA_RAW",
      secretAccessKey: "SECRET_RAW",
      refreshToken: "REFRESH_RAW",
      apiKey: "sk-live-123",
      safeField: "ok",
    }) as Record<string, unknown>;

    expect(redacted.accessKeyId).toBe("[REDACTED]");
    expect(redacted.secretAccessKey).toBe("[REDACTED]");
    expect(redacted.refreshToken).toBe("[REDACTED]");
    expect(redacted.apiKey).toBe("[REDACTED]");
    expect(redacted.safeField).toBe("ok");
  });

  it("5. binds Google OAuth state + PKCE payloads to user identity", () => {
    const { codeVerifier, codeChallenge } = generatePkcePair();
    expect(codeVerifier.length).toBeGreaterThan(20);
    expect(codeChallenge).not.toBe(codeVerifier);

    const stateCookie = encryptCredentials(
      { state: "nonce-123", codeVerifier, workspaceId: "ws-1", issuedAt: Date.now() },
      "dockmore:oauth:google:user-1",
    );

    expect(() => decryptCredentials(stateCookie, "dockmore:oauth:google:attacker-user")).toThrow(
      /Failed to decrypt/i,
    );
  });

  it("6. blocks SSRF targets including loopback, RFC1918 private, and cloud metadata IPs", async () => {
    const blockedUrls = [
      "https://127.0.0.1:9000",
      "https://localhost/bucket",
      "https://169.254.169.254/latest/meta-data",
      "https://10.0.0.5/s3",
      "https://192.168.1.10/s3",
      "http://s3.us-east-1.amazonaws.com",
    ];

    for (const url of blockedUrls) {
      await expect(
        validateExternalS3Endpoint(url, {
          allowPrivateEndpoints: false,
          requireHttps: true,
          resolveDns: false,
        }),
      ).rejects.toThrow();
    }
  });

  it("7. rejects forged or replayed Stripe & Razorpay webhook signatures and checkout secrets", async () => {
    const stripeSecret = "whsec_security_test";
    const payload = JSON.stringify({ id: "evt_replay" });
    const oldTs = 1_700_000_000;
    const stripeSig = crypto
      .createHmac("sha256", stripeSecret)
      .update(`${oldTs}.${payload}`, "utf8")
      .digest("hex");

    expect(() =>
      verifyStripeWebhookSignature(
        payload,
        `t=${oldTs},v1=${stripeSig}`,
        stripeSecret,
        oldTs + 600,
      ),
    ).toThrow(/tolerance window/i);

    expect(() =>
      verifyRazorpayWebhookSignature(payload, "deadbeef".repeat(8), "rzp_secret"),
    ).toThrow(/Invalid Razorpay webhook signature/i);

    const reversedPaymentSig = crypto
      .createHmac("sha256", "rzp_key_secret_top_secret")
      .update("sub_123|pay_456", "utf8")
      .digest("hex");

    expect(() =>
      verifyRazorpaySubscriptionSignature({
        paymentId: "pay_456",
        subscriptionId: "sub_123",
        signature: reversedPaymentSig,
        keySecret: "rzp_key_secret_top_secret",
      }),
    ).toThrow(/Invalid Razorpay payment signature/i);

    process.env.RAZORPAY_KEY_ID = "rzp_test_pub";
    process.env.RAZORPAY_KEY_SECRET = "rzp_key_secret_top_secret";
    process.env.RAZORPAY_WEBHOOK_SECRET = "rzp_webhook_secret_top_secret";
    process.env.RAZORPAY_PLAN_PRO_MONTHLY = "plan_pro_mo";

    const adapter = new RazorpayBillingAdapter(() => ({
      customers: {
        create: vi.fn(async () => ({ id: "cust_sec_1", entity: "customer", created_at: 1 })),
        all: vi.fn(async () => ({ entity: "collection", count: 0, items: [] })),
      },
      subscriptions: {
        create: vi.fn(async () => ({
          id: "sub_sec_1",
          entity: "subscription",
          plan_id: "plan_pro_mo",
          total_count: 120,
          status: "created" as const,
          short_url: "https://rzp.io/i/sec",
          charge_at: 1,
          start_at: 1,
          end_at: 2,
          auth_attempts: 0,
          paid_count: 0,
          created_at: 1,
          has_scheduled_changes: false,
          source: "api",
          remaining_count: "120",
          customer_id: "cust_sec_1",
          payment_method: null,
        })),
        fetch: vi.fn(),
        cancel: vi.fn(),
      },
      payments: { fetch: vi.fn() },
    }));

    const checkoutResult = await adapter.createCheckoutSession({
      userId: "user_1",
      workspaceId: "ws_1",
      email: "sec@example.com",
      name: "Sec User",
      planCode: "pro",
      billingInterval: "monthly",
      successUrl: "https://dockmore.example/billing?checkout=pending",
      cancelUrl: "https://dockmore.example/billing?checkout=cancelled",
    });

    const serializedCheckout = JSON.stringify(checkoutResult);
    expect(serializedCheckout).not.toContain("rzp_key_secret_top_secret");
    expect(serializedCheckout).not.toContain("rzp_webhook_secret_top_secret");
  });

  it("8. enforces move verification before source deletion and rate limits burst calls", async () => {
    const sourceAdapter = {
      provider: "s3",
      deleteItem: vi.fn(async () => undefined),
      downloadStream: vi.fn(async () => ({
        stream: Readable.from(Buffer.from("payload")),
        name: "doc.pdf",
        mimeType: "application/pdf",
        size: 7,
      })),
      getMetadata: vi.fn(async () => ({
        providerFileId: "src/doc.pdf",
        name: "doc.pdf",
        size: 7,
        isFolder: false,
      })),
    } as unknown as StorageProviderAdapter;

    const destinationAdapter = {
      provider: "s3",
      uploadStream: vi.fn(async () => ({
        providerFileId: "dst/doc.pdf",
        name: "doc.pdf",
        size: 3,
        isFolder: false,
      })),
      getMetadata: vi.fn(async () => ({
        providerFileId: "dst/doc.pdf",
        name: "doc.pdf",
        size: 3, // corrupted size mismatch
        isFolder: false,
      })),
    } as unknown as StorageProviderAdapter;

    await expect(
      executeTransferWithAdapters({
        operation: "move",
        sameConnection: false,
        sourceAdapter,
        destinationAdapter,
        sourceFileId: "src/doc.pdf",
        isCancelled: async () => false,
        onStageChange: async () => undefined,
      }),
    ).rejects.toThrow(/size mismatch/i);

    expect(sourceAdapter.deleteItem).not.toHaveBeenCalled();

    for (let i = 0; i < 5; i += 1) {
      const res = await checkRateLimit("sec-burst", { limit: 5, windowSeconds: 60 });
      expect(res.allowed).toBe(true);
    }
    const blocked = await checkRateLimit("sec-burst", { limit: 5, windowSeconds: 60 });
    expect(blocked.allowed).toBe(false);
  });

  it("9. keeps AI anti-fabrication guardrails and strips XSS vectors from rich HTML", () => {
    expect(DEFAULT_AI_PROMPTS.draft.systemPrompt).toContain(
      "NEVER invent unsupported storage integrations",
    );

    const xssPayload =
      '<p>Clean</p><script>steal()</script><svg onload="alert(1)"></svg><img src="https://x.test/a.png" onerror="alert(2)"><a href="javascript:void(0)">bad</a>';
    const sanitized = sanitizeRichHtml(xssPayload);

    expect(sanitized).toContain("<p>Clean</p>");
    expect(sanitized).not.toContain("<script");
    expect(sanitized).not.toContain("onload");
    expect(sanitized).not.toContain("onerror");
    expect(sanitized).not.toContain("javascript:");
  });

  it("10. blocks search-engine indexing of all private workspace, auth, and admin routes", () => {
    const robotsConfig = robots();
    const firstRule = Array.isArray(robotsConfig.rules)
      ? robotsConfig.rules[0]
      : robotsConfig.rules;
    expect(firstRule.disallow).toContain("/admin/");
    expect(firstRule.disallow).toContain("/dashboard/");
    expect(firstRule.disallow).toContain("/api/");

    expect(isPrivatePath("/admin/seo")).toBe(true);
    expect(isPrivatePath("/dashboard/support")).toBe(true);
    expect(
      buildPageMetadata({
        title: "Private",
        description: "Private",
        path: "/dashboard/support",
        noIndex: false,
      }).robots,
    ).toEqual({ index: false, follow: false });
  });

  it("11. keeps Dropbox, OneDrive, and Box OAuth uploads server-side without token exposure", async () => {
    const dbx = new DropboxAdapter({
      accessToken: "secret-dbx-token",
      refreshToken: "secret-dbx-refresh",
      expiryDate: Date.now() + 3600_000,
    });
    const od = new OneDriveAdapter({
      accessToken: "secret-od-token",
      refreshToken: "secret-od-refresh",
      expiryDate: Date.now() + 3600_000,
    });
    const box = new BoxAdapter({
      accessToken: "secret-box-token",
      refreshToken: "secret-box-refresh",
      expiryDate: Date.now() + 3600_000,
    });

    for (const adapter of [dbx, od, box]) {
      const init = await adapter.initUpload({
        fileName: "test.txt",
        mimeType: "text/plain",
        size: 12,
      });
      expect(init.strategy).toBe("server");
      expect(init.uploadUrl).toBeUndefined();
      expect(JSON.stringify(init)).not.toContain("secret-");
    }

    await expect(
      validateExternalS3Endpoint("http://169.254.169.254/latest", {
        allowPrivateEndpoints: false,
        requireHttps: true,
        resolveDns: false,
      }),
    ).rejects.toThrow();
  });

  it("12. never leaks Better Auth OAuth secrets or client IDs in public provider discovery", () => {
    const providers = getEnabledAuthOAuthProviders({
      AUTH_GOOGLE_CLIENT_ID: "pub-google-id-secret",
      AUTH_GOOGLE_CLIENT_SECRET: "super-secret-google-key",
      AUTH_GITHUB_CLIENT_ID: "pub-github-id",
      AUTH_GITHUB_CLIENT_SECRET: "",
      AUTH_MICROSOFT_CLIENT_ID: "pub-ms-id",
      AUTH_MICROSOFT_CLIENT_SECRET: "super-secret-ms-key",
      AUTH_MICROSOFT_TENANT_ID: "custom-tenant-id",
      AUTH_CLOUDFLARE_CLIENT_ID: "pub-cf-pkce-client-id",
      AUTH_CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD: "none",
    });

    expect(providers).toEqual([
      { id: "google", name: "Google" },
      { id: "microsoft", name: "Microsoft" },
      { id: "cloudflare", name: "Cloudflare" },
    ]);

    const serialized = JSON.stringify(providers);
    expect(serialized).not.toContain("pub-google-id-secret");
    expect(serialized).not.toContain("super-secret");
    expect(serialized).not.toContain("custom-tenant-id");
    expect(serialized).not.toContain("pub-cf-pkce-client-id");
    expect(serialized).not.toContain("github");

    const postProviders = getEnabledAuthOAuthProviders({
      AUTH_CLOUDFLARE_CLIENT_ID: "cf-post-id-hidden",
      AUTH_CLOUDFLARE_CLIENT_SECRET: "super-secret-cf-post-key",
      AUTH_CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD: "client_secret_post",
    });
    expect(postProviders).toEqual([{ id: "cloudflare", name: "Cloudflare" }]);
    const postSerialized = JSON.stringify(postProviders);
    expect(postSerialized).not.toContain("cf-post-id-hidden");
    expect(postSerialized).not.toContain("super-secret-cf-post-key");
  });

  it("13. enforces PKCE, disableSignUp, and login isolation on Better Auth storage OAuth providers", () => {
    const configs = buildBetterAuthStorageOAuthConfigs({
      GOOGLE_CLIENT_ID: "g-id",
      GOOGLE_CLIENT_SECRET: "g-secret",
      DROPBOX_CLIENT_ID: "dbx-id",
      DROPBOX_CLIENT_SECRET: "dbx-secret",
      MICROSOFT_CLIENT_ID: "ms-id",
      MICROSOFT_CLIENT_SECRET: "ms-secret",
      BOX_CLIENT_ID: "box-id",
      BOX_CLIENT_SECRET: "box-secret",
      CLOUDFLARE_CLIENT_ID: "cf-id",
      CLOUDFLARE_CLIENT_SECRET: "cf-secret",
    });

    expect(configs).toHaveLength(5);
    for (const cfg of configs) {
      expect(cfg.pkce).toBe(true);
      expect(cfg.disableSignUp).toBe(true);
      expect(isBetterAuthStorageProviderId(cfg.providerId)).toBe(true);
    }

    expect(isBetterAuthStorageProviderId("google")).toBe(false);
    expect(isBetterAuthStorageProviderId("github")).toBe(false);
    expect(isBetterAuthStorageProviderId("microsoft")).toBe(false);
    expect(isBetterAuthStorageProviderId("cloudflare")).toBe(false);

    const publicCfConfigs = buildBetterAuthStorageOAuthConfigs({
      CLOUDFLARE_CLIENT_ID: "cf-public-pkce-id",
    });
    expect(publicCfConfigs).toHaveLength(1);
    expect(publicCfConfigs[0].providerId).toBe("storage_cloudflare_r2");
    expect(publicCfConfigs[0].tokenEndpointAuth).toEqual({ method: "none" });
    expect("clientSecret" in publicCfConfigs[0]).toBe(false);
    expect(publicCfConfigs[0].pkce).toBe(true);
    expect(publicCfConfigs[0].disableSignUp).toBe(true);
  });
});

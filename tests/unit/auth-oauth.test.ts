import mongoose from "mongoose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildBetterAuthSocialProviders,
  getEnabledAuthOAuthProviders,
} from "@/lib/auth/oauth-config";
import { formatAuthOAuthError, getAuthProviderLabel } from "@/lib/auth/oauth-providers";
import { AuthenticationError } from "@/lib/errors";

const mockRequireTenantContext = vi.fn();
const mockSetPassword = vi.fn();
const mockCreateNotification = vi.fn().mockResolvedValue(undefined);

vi.mock("@/lib/authorization/tenant", () => ({
  requireTenantContext: (...args: unknown[]) => mockRequireTenantContext(...args),
}));

vi.mock("@/lib/auth/auth", () => ({
  getAuth: async () => ({
    api: {
      setPassword: (...args: unknown[]) => mockSetPassword(...args),
    },
  }),
}));

vi.mock("@/modules/notifications/notification.service", () => ({
  createNotification: (...args: unknown[]) => mockCreateNotification(...args),
}));

describe("Better Auth Social OAuth Configuration & Routes", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.AUTH_GOOGLE_CLIENT_ID;
    delete process.env.AUTH_GOOGLE_CLIENT_SECRET;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.AUTH_GITHUB_CLIENT_ID;
    delete process.env.AUTH_GITHUB_CLIENT_SECRET;
    delete process.env.GITHUB_CLIENT_ID;
    delete process.env.GITHUB_CLIENT_SECRET;
    delete process.env.AUTH_MICROSOFT_CLIENT_ID;
    delete process.env.AUTH_MICROSOFT_CLIENT_SECRET;
    delete process.env.AUTH_MICROSOFT_TENANT_ID;
    delete process.env.MICROSOFT_CLIENT_ID;
    delete process.env.MICROSOFT_CLIENT_SECRET;
    delete process.env.MICROSOFT_TENANT_ID;
    delete process.env.AUTH_CLOUDFLARE_CLIENT_ID;
    delete process.env.AUTH_CLOUDFLARE_CLIENT_SECRET;
    delete process.env.AUTH_CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD;
    delete process.env.CLOUDFLARE_CLIENT_ID;
    delete process.env.CLOUDFLARE_CLIENT_SECRET;
    delete process.env.CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("returns empty providers when no OAuth credentials are configured", () => {
    expect(buildBetterAuthSocialProviders({})).toEqual({});
    expect(getEnabledAuthOAuthProviders({})).toEqual([]);
  });

  it("enables Google, GitHub, Microsoft, and Cloudflare when AUTH_* env vars are set", () => {
    const env: Record<string, string | undefined> = {
      AUTH_GOOGLE_CLIENT_ID: "google-id",
      AUTH_GOOGLE_CLIENT_SECRET: "google-secret",
      AUTH_GITHUB_CLIENT_ID: "github-id",
      AUTH_GITHUB_CLIENT_SECRET: "github-secret",
      AUTH_MICROSOFT_CLIENT_ID: "ms-id",
      AUTH_MICROSOFT_CLIENT_SECRET: "ms-secret",
      AUTH_MICROSOFT_TENANT_ID: "organizations",
      AUTH_CLOUDFLARE_CLIENT_ID: "cf-id",
      AUTH_CLOUDFLARE_CLIENT_SECRET: "cf-secret",
    };

    const config = buildBetterAuthSocialProviders(env);
    expect(config).toEqual({
      google: {
        clientId: "google-id",
        clientSecret: "google-secret",
        prompt: "select_account",
      },
      github: {
        clientId: "github-id",
        clientSecret: "github-secret",
      },
      microsoft: {
        clientId: "ms-id",
        clientSecret: "ms-secret",
        tenantId: "organizations",
        prompt: "select_account",
      },
      cloudflare: {
        clientId: "cf-id",
        clientSecret: "cf-secret",
        tokenEndpointAuth: { method: "client_secret_basic" },
      },
    });

    expect(getEnabledAuthOAuthProviders(env)).toEqual([
      { id: "google", name: "Google" },
      { id: "github", name: "GitHub" },
      { id: "microsoft", name: "Microsoft" },
      { id: "cloudflare", name: "Cloudflare" },
    ]);
  });

  it("falls back to shared provider env vars and prioritizes AUTH_* overrides", () => {
    const fallbackEnv: Record<string, string | undefined> = {
      GOOGLE_CLIENT_ID: "shared-google-id",
      GOOGLE_CLIENT_SECRET: "shared-google-secret",
      GITHUB_CLIENT_ID: "shared-github-id",
      GITHUB_CLIENT_SECRET: "shared-github-secret",
      MICROSOFT_CLIENT_ID: "shared-ms-id",
      MICROSOFT_CLIENT_SECRET: "shared-ms-secret",
      MICROSOFT_TENANT_ID: "consumers",
    };

    expect(buildBetterAuthSocialProviders(fallbackEnv)).toEqual({
      google: {
        clientId: "shared-google-id",
        clientSecret: "shared-google-secret",
        prompt: "select_account",
      },
      github: {
        clientId: "shared-github-id",
        clientSecret: "shared-github-secret",
      },
      microsoft: {
        clientId: "shared-ms-id",
        clientSecret: "shared-ms-secret",
        tenantId: "consumers",
        prompt: "select_account",
      },
    });

    const overrideEnv: Record<string, string | undefined> = {
      ...fallbackEnv,
      AUTH_GOOGLE_CLIENT_ID: "dedicated-google-id",
      AUTH_GOOGLE_CLIENT_SECRET: "dedicated-google-secret",
      AUTH_MICROSOFT_TENANT_ID: "common",
    };

    const overridden = buildBetterAuthSocialProviders(overrideEnv);
    expect(overridden.google?.clientId).toBe("dedicated-google-id");
    expect(overridden.google?.clientSecret).toBe("dedicated-google-secret");
    expect(overridden.microsoft?.tenantId).toBe("common");
  });

  it("supports Cloudflare public PKCE (none) and client_secret_post without cross-env secret leaks", () => {
    const publicPkceEnv: Record<string, string | undefined> = {
      AUTH_CLOUDFLARE_CLIENT_ID: "cf-public-id",
    };
    const publicPkce = buildBetterAuthSocialProviders(publicPkceEnv);
    expect(publicPkce.cloudflare).toEqual({
      clientId: "cf-public-id",
      tokenEndpointAuth: { method: "none" },
    });
    expect("clientSecret" in (publicPkce.cloudflare ?? {})).toBe(false);
    expect(getEnabledAuthOAuthProviders(publicPkceEnv)).toEqual([
      { id: "cloudflare", name: "Cloudflare" },
    ]);

    const postEnv: Record<string, string | undefined> = {
      AUTH_CLOUDFLARE_CLIENT_ID: "cf-post-id",
      AUTH_CLOUDFLARE_CLIENT_SECRET: "cf-post-secret",
      AUTH_CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD: "client_secret_post",
    };
    expect(buildBetterAuthSocialProviders(postEnv).cloudflare).toEqual({
      clientId: "cf-post-id",
      clientSecret: "cf-post-secret",
      tokenEndpointAuth: { method: "client_secret_post" },
    });

    const explicitNoneWithSecret = buildBetterAuthSocialProviders({
      AUTH_CLOUDFLARE_CLIENT_ID: "cf-none-id",
      AUTH_CLOUDFLARE_CLIENT_SECRET: "stray-secret",
      AUTH_CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD: "none",
    });
    expect(explicitNoneWithSecret.cloudflare).toEqual({
      clientId: "cf-none-id",
      tokenEndpointAuth: { method: "none" },
    });
    expect("clientSecret" in (explicitNoneWithSecret.cloudflare ?? {})).toBe(false);

    // Dedicated AUTH_CLOUDFLARE_CLIENT_ID must not inherit CLOUDFLARE_CLIENT_SECRET/METHOD from R2.
    const isolatedEnv: Record<string, string | undefined> = {
      AUTH_CLOUDFLARE_CLIENT_ID: "cf-dedicated-public-id",
      CLOUDFLARE_CLIENT_ID: "cf-r2-id",
      CLOUDFLARE_CLIENT_SECRET: "cf-r2-secret",
      CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD: "client_secret_post",
    };
    const isolated = buildBetterAuthSocialProviders(isolatedEnv);
    expect(isolated.cloudflare).toEqual({
      clientId: "cf-dedicated-public-id",
      tokenEndpointAuth: { method: "none" },
    });
    expect("clientSecret" in (isolated.cloudflare ?? {})).toBe(false);

    // Secret-requiring methods without a secret and invalid methods fail closed.
    expect(
      buildBetterAuthSocialProviders({
        AUTH_CLOUDFLARE_CLIENT_ID: "cf-id",
        AUTH_CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD: "client_secret_basic",
      }),
    ).toEqual({});
    expect(
      buildBetterAuthSocialProviders({
        AUTH_CLOUDFLARE_CLIENT_ID: "cf-id",
        AUTH_CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD: "client_secret_post",
      }),
    ).toEqual({});
    expect(
      buildBetterAuthSocialProviders({
        AUTH_CLOUDFLARE_CLIENT_ID: "cf-id",
        AUTH_CLOUDFLARE_CLIENT_SECRET: "cf-secret",
        AUTH_CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD: "invalid_method",
      }),
    ).toEqual({});
  });

  it("ignores partially configured or whitespace-only OAuth credentials", () => {
    const partialEnv: Record<string, string | undefined> = {
      AUTH_GOOGLE_CLIENT_ID: "only-id",
      AUTH_GOOGLE_CLIENT_SECRET: "   ",
      AUTH_GITHUB_CLIENT_SECRET: "only-secret",
      AUTH_MICROSOFT_CLIENT_ID: "ms-id",
    };

    expect(buildBetterAuthSocialProviders(partialEnv)).toEqual({});
    expect(getEnabledAuthOAuthProviders(partialEnv)).toEqual([]);
  });

  it("maps Better Auth OAuth error codes and provider labels cleanly", () => {
    expect(getAuthProviderLabel("credential")).toBe("Email & Password");
    expect(getAuthProviderLabel("google")).toBe("Google");
    expect(getAuthProviderLabel("github")).toBe("GitHub");
    expect(getAuthProviderLabel("microsoft")).toBe("Microsoft");

    expect(formatAuthOAuthError(null)).toBeNull();
    expect(formatAuthOAuthError("")).toBeNull();
    expect(formatAuthOAuthError("access_denied")).toContain("cancelled");
    expect(formatAuthOAuthError("state_mismatch")).toContain("expired");
    expect(formatAuthOAuthError("account_not_linked")).toContain("Settings");
    expect(formatAuthOAuthError("email_doesn't_match")).toContain("does not match");
    expect(formatAuthOAuthError("SOCIAL_ACCOUNT_ALREADY_LINKED")).toContain("already linked");
    expect(formatAuthOAuthError("FAILED_TO_UNLINK_LAST_ACCOUNT")).toContain("only sign-in method");
    expect(formatAuthOAuthError("SESSION_EXPIRED")).toContain("sign out and sign in");
    expect(formatAuthOAuthError("invalid_scope")).toContain("scopes");
    expect(formatAuthOAuthError("invalid_client")).toContain("client credentials");
    expect(
      formatAuthOAuthError("unknown_provider_error", "<script>alert(1)</script>"),
    ).not.toContain("<script>");
  });

  it("serves public OAuth providers via GET /api/v1/auth/providers without leaking credentials", async () => {
    process.env.AUTH_GOOGLE_CLIENT_ID = "secret-google-client-id";
    process.env.AUTH_GOOGLE_CLIENT_SECRET = "super-secret-google-secret";
    process.env.AUTH_GITHUB_CLIENT_ID = "secret-github-client-id";
    process.env.AUTH_GITHUB_CLIENT_SECRET = "super-secret-github-secret";

    const { GET } = await import("@/app/api/v1/auth/providers/route");
    const response = await GET(new Request("http://localhost:3000/api/v1/auth/providers"));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");

    const text = await response.text();
    expect(text).not.toContain("secret-google");
    expect(text).not.toContain("super-secret");
    expect(text).not.toContain("clientId");
    expect(text).not.toContain("clientSecret");

    const json = JSON.parse(text) as {
      ok: boolean;
      data: { providers: Array<{ id: string; name: string }> };
    };
    expect(json).toEqual({
      ok: true,
      data: {
        providers: [
          { id: "google", name: "Google" },
          { id: "github", name: "GitHub" },
        ],
      },
    });
  });

  it("enforces authentication and password validation on POST /api/v1/account/set-password", async () => {
    const { POST } = await import("@/app/api/v1/account/set-password/route");

    mockRequireTenantContext.mockRejectedValueOnce(
      new AuthenticationError("Authentication required"),
    );
    const unauthRes = await POST(
      new Request("http://localhost:3000/api/v1/account/set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword: "valid-password-123" }),
      }),
    );
    expect(unauthRes.status).toBe(401);

    mockRequireTenantContext.mockResolvedValue({
      user: { id: "user-1", email: "oauth@example.com", name: "OAuth User", emailVerified: true },
      workspaceId: new mongoose.Types.ObjectId(),
      workspaceIdStr: "ws-1",
    });

    const shortRes = await POST(
      new Request("http://localhost:3000/api/v1/account/set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword: "short" }),
      }),
    );
    expect(shortRes.status).toBe(400);
    expect(mockSetPassword).not.toHaveBeenCalled();

    mockSetPassword.mockResolvedValueOnce({ status: true });
    const okRes = await POST(
      new Request("http://localhost:3000/api/v1/account/set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword: "strong-password-123" }),
      }),
    );
    expect(okRes.status).toBe(200);
    expect(mockSetPassword).toHaveBeenCalledWith(
      expect.objectContaining({
        body: { newPassword: "strong-password-123" },
      }),
    );
    expect(mockCreateNotification).toHaveBeenCalledTimes(1);
  });
});

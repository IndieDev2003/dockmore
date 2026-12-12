import mongoose from "mongoose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildBetterAuthStorageOAuthConfigs } from "@/lib/auth/storage-oauth";
import {
  fromBetterAuthStorageProviderId,
  isBetterAuthStorageProviderId,
  isOAuthStorageProviderSlug,
  toBetterAuthStorageProviderId,
} from "@/lib/auth/storage-oauth-providers";
import { AuthenticationError, UsageLimitError } from "@/lib/errors";
import { getProviderCatalog } from "@/providers/registry";

const mockRequireTenantContext = vi.fn();
const mockSyncBetterAuthStorageConnection = vi.fn();

vi.mock("@/lib/authorization/tenant", () => ({
  requireTenantContext: (...args: unknown[]) => mockRequireTenantContext(...args),
}));

vi.mock("@/lib/auth/storage-oauth-sync", () => ({
  syncBetterAuthStorageConnection: (...args: unknown[]) =>
    mockSyncBetterAuthStorageConnection(...args),
}));

describe("Better Auth Storage Provider OAuth Integration", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.DROPBOX_CLIENT_ID;
    delete process.env.DROPBOX_CLIENT_SECRET;
    delete process.env.MICROSOFT_CLIENT_ID;
    delete process.env.MICROSOFT_CLIENT_SECRET;
    delete process.env.MICROSOFT_TENANT_ID;
    delete process.env.BOX_CLIENT_ID;
    delete process.env.BOX_CLIENT_SECRET;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("maps storage slugs and Better Auth storage provider IDs accurately", () => {
    expect(toBetterAuthStorageProviderId("google_drive")).toBe("storage_google_drive");
    expect(toBetterAuthStorageProviderId("dropbox")).toBe("storage_dropbox");
    expect(toBetterAuthStorageProviderId("onedrive")).toBe("storage_onedrive");
    expect(toBetterAuthStorageProviderId("box")).toBe("storage_box");

    expect(fromBetterAuthStorageProviderId("storage_google_drive")).toBe("google_drive");
    expect(fromBetterAuthStorageProviderId("storage_dropbox")).toBe("dropbox");
    expect(fromBetterAuthStorageProviderId("storage_onedrive")).toBe("onedrive");
    expect(fromBetterAuthStorageProviderId("storage_box")).toBe("box");
    expect(fromBetterAuthStorageProviderId("storage_cloudflare_r2")).toBeNull();
    expect(fromBetterAuthStorageProviderId("google")).toBeNull();

    expect(isBetterAuthStorageProviderId("storage_google_drive")).toBe(true);
    expect(isBetterAuthStorageProviderId("storage_cloudflare_r2")).toBe(true);
    expect(isBetterAuthStorageProviderId("google")).toBe(false);
    expect(isOAuthStorageProviderSlug("onedrive")).toBe(true);
    expect(isOAuthStorageProviderSlug("s3")).toBe(false);
  });

  it("registers configured storage providers in genericOAuth with PKCE and disableSignUp", () => {
    expect(buildBetterAuthStorageOAuthConfigs({})).toEqual([]);

    const configs = buildBetterAuthStorageOAuthConfigs({
      GOOGLE_CLIENT_ID: "g-id",
      GOOGLE_CLIENT_SECRET: "g-secret",
      DROPBOX_CLIENT_ID: "dbx-id",
      DROPBOX_CLIENT_SECRET: "dbx-secret",
      MICROSOFT_CLIENT_ID: "ms-id",
      MICROSOFT_CLIENT_SECRET: "ms-secret",
      MICROSOFT_TENANT_ID: "organizations",
      BOX_CLIENT_ID: "box-id",
      BOX_CLIENT_SECRET: "box-secret",
      CLOUDFLARE_CLIENT_ID: "cf-id",
      CLOUDFLARE_CLIENT_SECRET: "cf-secret",
    });

    expect(configs.map((c) => c.providerId)).toEqual([
      "storage_google_drive",
      "storage_dropbox",
      "storage_onedrive",
      "storage_box",
      "storage_cloudflare_r2",
    ]);

    for (const cfg of configs) {
      expect(cfg.pkce).toBe(true);
      expect(cfg.disableSignUp).toBe(true);
    }

    const googleCfg = configs.find((c) => c.providerId === "storage_google_drive");
    expect(googleCfg?.accessType).toBe("offline");
    expect(googleCfg?.prompt).toBe("consent");
    expect(googleCfg?.scopes).toContain("https://www.googleapis.com/auth/drive");

    const dbxCfg = configs.find((c) => c.providerId === "storage_dropbox");
    expect(dbxCfg?.authorizationUrlParams).toEqual({ token_access_type: "offline" });

    const odCfg = configs.find((c) => c.providerId === "storage_onedrive");
    expect(odCfg?.authorizationUrl).toContain("/organizations/oauth2/v2.0/authorize");
    expect(odCfg?.tokenUrl).toContain("/organizations/oauth2/v2.0/token");
  });

  it("omits partially configured storage OAuth credentials", () => {
    const configs = buildBetterAuthStorageOAuthConfigs({
      GOOGLE_CLIENT_ID: "only-id",
      DROPBOX_CLIENT_SECRET: "only-secret",
      MICROSOFT_CLIENT_ID: "ms-id",
      MICROSOFT_CLIENT_SECRET: "   ",
      BOX_CLIENT_ID: "box-id",
      BOX_CLIENT_SECRET: "box-secret",
    });

    expect(configs.map((c) => c.providerId)).toEqual(["storage_box"]);
  });

  it("exposes betterAuthProviderId in provider catalog without leaking secrets", () => {
    process.env.GOOGLE_CLIENT_ID = "secret-google-id";
    process.env.GOOGLE_CLIENT_SECRET = "secret-google-secret";
    process.env.DROPBOX_CLIENT_ID = "secret-dbx-id";
    process.env.DROPBOX_CLIENT_SECRET = "secret-dbx-secret";

    const catalog = getProviderCatalog();
    const googleDrive = catalog.find((item) => item.id === "google_drive");
    const dropbox = catalog.find((item) => item.id === "dropbox");
    const onedrive = catalog.find((item) => item.id === "onedrive");
    const box = catalog.find((item) => item.id === "box");

    expect(googleDrive?.betterAuthProviderId).toBe("storage_google_drive");
    expect(googleDrive?.configured).toBe(true);
    expect(dropbox?.betterAuthProviderId).toBe("storage_dropbox");
    expect(dropbox?.configured).toBe(true);
    expect(onedrive?.betterAuthProviderId).toBe("storage_onedrive");
    expect(onedrive?.configured).toBe(false);
    expect(box?.betterAuthProviderId).toBe("storage_box");
    expect(box?.configured).toBe(false);

    const serialized = JSON.stringify(catalog);
    expect(serialized).not.toContain("secret-google");
    expect(serialized).not.toContain("secret-dbx");
  });

  it("handles GET /api/v1/connections/oauth/better-auth/complete redirects and errors", async () => {
    const { GET } = await import("@/app/api/v1/connections/oauth/better-auth/complete/route");

    const badProviderRes = await GET(
      new Request(
        "http://localhost:3000/api/v1/connections/oauth/better-auth/complete?provider=invalid",
      ),
    );
    expect(badProviderRes.status).toBe(307);
    expect(badProviderRes.headers.get("location")).toBe(
      "http://localhost:3000/connections?oauthError=unsupported_provider",
    );

    const workspaceId = new mongoose.Types.ObjectId();
    mockRequireTenantContext.mockResolvedValue({
      user: { id: "user-1", email: "user@example.com", name: "User", emailVerified: true },
      workspaceId,
      workspaceIdStr: workspaceId.toString(),
    });

    mockSyncBetterAuthStorageConnection.mockResolvedValueOnce({
      id: "conn-123",
      provider: "dropbox",
    });

    const okRes = await GET(
      new Request(
        "http://localhost:3000/api/v1/connections/oauth/better-auth/complete?provider=dropbox&name=Work",
      ),
    );
    expect(okRes.status).toBe(307);
    expect(okRes.headers.get("location")).toBe(
      "http://localhost:3000/connections?connected=conn-123",
    );
    expect(mockSyncBetterAuthStorageConnection).toHaveBeenCalledWith({
      userId: "user-1",
      workspaceId,
      provider: "dropbox",
      customName: "Work",
    });

    mockSyncBetterAuthStorageConnection.mockRejectedValueOnce(
      new UsageLimitError("Connection limit reached", {
        metric: "connections",
        currentUsage: 2,
        limit: 2,
      }),
    );

    const limitRes = await GET(
      new Request(
        "http://localhost:3000/api/v1/connections/oauth/better-auth/complete?provider=dropbox",
      ),
    );
    expect(limitRes.status).toBe(307);
    expect(limitRes.headers.get("location")).toBe(
      "http://localhost:3000/connections?oauthError=usage_limit_reached",
    );
  });

  it("handles POST /api/v1/connections/oauth/better-auth/sync auth, validation, and sync", async () => {
    const { POST } = await import("@/app/api/v1/connections/oauth/better-auth/sync/route");

    mockRequireTenantContext.mockRejectedValueOnce(
      new AuthenticationError("Authentication required"),
    );
    const unauthRes = await POST(
      new Request("http://localhost:3000/api/v1/connections/oauth/better-auth/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: "google_drive" }),
      }),
    );
    expect(unauthRes.status).toBe(401);

    const workspaceId = new mongoose.Types.ObjectId();
    mockRequireTenantContext.mockResolvedValue({
      user: { id: "user-1", email: "user@example.com", name: "User", emailVerified: true },
      workspaceId,
      workspaceIdStr: workspaceId.toString(),
    });

    const badBodyRes = await POST(
      new Request("http://localhost:3000/api/v1/connections/oauth/better-auth/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: "s3" }),
      }),
    );
    expect(badBodyRes.status).toBe(400);

    mockSyncBetterAuthStorageConnection.mockResolvedValueOnce({
      id: "conn-456",
      provider: "onedrive",
      name: "OneDrive (user@example.com)",
    });

    const okRes = await POST(
      new Request("http://localhost:3000/api/v1/connections/oauth/better-auth/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "onedrive",
          betterAuthAccountId: "ba-acc-1",
          name: "Work OneDrive",
        }),
      }),
    );
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as { ok: boolean; data: { connection: { id: string } } };
    expect(okJson).toEqual({
      ok: true,
      data: {
        connection: {
          id: "conn-456",
          provider: "onedrive",
          name: "OneDrive (user@example.com)",
        },
      },
    });
    expect(mockSyncBetterAuthStorageConnection).toHaveBeenCalledWith({
      userId: "user-1",
      workspaceId,
      provider: "onedrive",
      betterAuthAccountId: "ba-acc-1",
      customName: "Work OneDrive",
    });
  });
});

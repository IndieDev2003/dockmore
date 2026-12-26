import { genericOAuth } from "better-auth/plugins";
import mongoose from "mongoose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildBetterAuthSocialProviders,
  getEnabledAuthOAuthProviders,
} from "@/lib/auth/oauth-config";
import {
  buildBetterAuthStorageOAuthConfigs,
  DEFAULT_CLOUDFLARE_R2_SCOPES,
  resolveCloudflareOAuthScopes,
} from "@/lib/auth/storage-oauth";
import { AuthenticationError } from "@/lib/errors";
import {
  buildCloudflareTokenEndpointRequest,
  isCloudflareOAuthConfigured,
  parseCloudflareR2Usage,
} from "@/modules/cloudflare/cloudflare-r2.service";

const mockRequireTenantContext = vi.fn();
const mockGetCloudflareOAuthStatus = vi.fn();
const mockDisconnectCloudflareOAuth = vi.fn();
const mockListCloudflareR2Buckets = vi.fn();
const mockCreateCloudflareR2Bucket = vi.fn();
const mockGetCloudflareR2BucketUsage = vi.fn();

vi.mock("@/lib/authorization/tenant", () => ({
  requireTenantContext: (...args: unknown[]) => mockRequireTenantContext(...args),
}));

vi.mock("@/modules/cloudflare/cloudflare-r2.service", async () => {
  const actual = await vi.importActual<typeof import("@/modules/cloudflare/cloudflare-r2.service")>(
    "@/modules/cloudflare/cloudflare-r2.service",
  );
  return {
    ...actual,
    getCloudflareOAuthStatus: (...args: unknown[]) => mockGetCloudflareOAuthStatus(...args),
    disconnectCloudflareOAuth: (...args: unknown[]) => mockDisconnectCloudflareOAuth(...args),
    listCloudflareR2Buckets: (...args: unknown[]) => mockListCloudflareR2Buckets(...args),
    createCloudflareR2Bucket: (...args: unknown[]) => mockCreateCloudflareR2Bucket(...args),
    getCloudflareR2BucketUsage: (...args: unknown[]) => mockGetCloudflareR2BucketUsage(...args),
  };
});

describe("Cloudflare OAuth, Bucket Creation & R2 Usage", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.AUTH_CLOUDFLARE_CLIENT_ID;
    delete process.env.AUTH_CLOUDFLARE_CLIENT_SECRET;
    delete process.env.AUTH_CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD;
    delete process.env.CLOUDFLARE_CLIENT_ID;
    delete process.env.CLOUDFLARE_CLIENT_SECRET;
    delete process.env.CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD;
    delete process.env.CLOUDFLARE_OAUTH_SCOPES;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("configures Cloudflare social login with AUTH_CLOUDFLARE_* and CLOUDFLARE_* fallback", () => {
    const fallback = buildBetterAuthSocialProviders({
      CLOUDFLARE_CLIENT_ID: "cf-shared-id",
      CLOUDFLARE_CLIENT_SECRET: "cf-shared-secret",
    });
    expect(fallback.cloudflare).toEqual({
      clientId: "cf-shared-id",
      clientSecret: "cf-shared-secret",
      tokenEndpointAuth: { method: "client_secret_basic" },
    });

    const dedicated = buildBetterAuthSocialProviders({
      CLOUDFLARE_CLIENT_ID: "cf-shared-id",
      CLOUDFLARE_CLIENT_SECRET: "cf-shared-secret",
      AUTH_CLOUDFLARE_CLIENT_ID: "cf-auth-id",
      AUTH_CLOUDFLARE_CLIENT_SECRET: "cf-auth-secret",
    });
    expect(dedicated.cloudflare?.clientId).toBe("cf-auth-id");

    expect(
      getEnabledAuthOAuthProviders({
        AUTH_CLOUDFLARE_CLIENT_ID: "cf-auth-id",
        AUTH_CLOUDFLARE_CLIENT_SECRET: "cf-auth-secret",
      }),
    ).toEqual([{ id: "cloudflare", name: "Cloudflare" }]);
  });

  it("registers storage_cloudflare_r2 in genericOAuth with PKCE, disableSignUp, and scopes", () => {
    expect(DEFAULT_CLOUDFLARE_R2_SCOPES).toEqual([
      "user-details.read",
      "account-settings.read",
      "workers-r2.read",
      "workers-r2.write",
      "offline_access",
    ]);
    expect(resolveCloudflareOAuthScopes({})).toEqual(DEFAULT_CLOUDFLARE_R2_SCOPES);
    expect(
      resolveCloudflareOAuthScopes({
        CLOUDFLARE_OAUTH_SCOPES: "account-settings.read, workers-r2.read workers-r2.write",
      }),
    ).toEqual(["account-settings.read", "workers-r2.read", "workers-r2.write"]);
    expect(
      resolveCloudflareOAuthScopes({
        CLOUDFLARE_OAUTH_SCOPES: "user-details.read,account.read,workers_r2.read,workers_r2.write",
      }),
    ).toEqual([
      "user-details.read",
      "account-settings.read",
      "workers-r2.read",
      "workers-r2.write",
    ]);

    const configs = buildBetterAuthStorageOAuthConfigs({
      CLOUDFLARE_CLIENT_ID: "cf-r2-id",
      CLOUDFLARE_CLIENT_SECRET: "cf-r2-secret",
    });
    expect(configs).toHaveLength(1);
    const cf = configs[0];
    expect(cf.providerId).toBe("storage_cloudflare_r2");
    expect(cf.authorizationUrl).toBe("https://dash.cloudflare.com/oauth2/auth");
    expect(cf.tokenUrl).toBe("https://dash.cloudflare.com/oauth2/token");
    expect(cf.tokenEndpointAuth).toEqual({ method: "client_secret_basic" });
    expect(cf.authentication).toBeUndefined();
    expect(cf.pkce).toBe(true);
    expect(cf.disableSignUp).toBe(true);
    expect(cf.scopes).toEqual(DEFAULT_CLOUDFLARE_R2_SCOPES);
  });

  it("supports public PKCE (none) and client_secret_post for Cloudflare R2 OAuth and genericOAuth", async () => {
    const publicEnv = { CLOUDFLARE_CLIENT_ID: "cf-public-r2-id" };
    expect(isCloudflareOAuthConfigured(publicEnv)).toBe(true);
    const publicConfigs = buildBetterAuthStorageOAuthConfigs(publicEnv);
    expect(publicConfigs).toHaveLength(1);
    const publicCf = publicConfigs[0];
    expect(publicCf.tokenEndpointAuth).toEqual({ method: "none" });
    expect("clientSecret" in publicCf).toBe(false);
    expect(publicCf.authentication).toBeUndefined();
    expect(publicCf.pkce).toBe(true);
    expect(publicCf.disableSignUp).toBe(true);

    const postEnv = {
      CLOUDFLARE_CLIENT_ID: "cf-post-r2-id",
      CLOUDFLARE_CLIENT_SECRET: "cf-post-r2-secret",
      CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD: "client_secret_post",
    };
    expect(isCloudflareOAuthConfigured(postEnv)).toBe(true);
    const postConfigs = buildBetterAuthStorageOAuthConfigs(postEnv);
    expect(postConfigs[0].tokenEndpointAuth).toEqual({ method: "client_secret_post" });
    expect(postConfigs[0].clientSecret).toBe("cf-post-r2-secret");
    expect(postConfigs[0].authentication).toBeUndefined();

    expect(
      isCloudflareOAuthConfigured({
        CLOUDFLARE_CLIENT_ID: "cf-id",
        CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD: "client_secret_basic",
      }),
    ).toBe(false);
    expect(
      buildBetterAuthStorageOAuthConfigs({
        CLOUDFLARE_CLIENT_ID: "cf-id",
        CLOUDFLARE_TOKEN_ENDPOINT_AUTH_METHOD: "client_secret_post",
      }),
    ).toEqual([]);

    // Verify Better Auth genericOAuth accepts all three auth modes without throwing.
    for (const env of [
      publicEnv,
      postEnv,
      { CLOUDFLARE_CLIENT_ID: "cf-basic-id", CLOUDFLARE_CLIENT_SECRET: "cf-basic-secret" },
    ]) {
      const plugin = genericOAuth({ config: buildBetterAuthStorageOAuthConfigs(env) });
      const initResult = await plugin.init?.({
        socialProviders: [],
        logger: { error: vi.fn(), warn: vi.fn() },
        baseURL: "http://localhost:3000",
      } as never);
      expect(initResult?.context?.socialProviders).toHaveLength(1);
    }
  });

  it("formats Cloudflare token endpoint requests for basic, post, and none auth methods", () => {
    const basicReq = buildCloudflareTokenEndpointRequest(
      {
        clientId: "cf id",
        clientSecret: "sec:ret",
        tokenEndpointAuth: { method: "client_secret_basic" },
      },
      { grant_type: "refresh_token", refresh_token: "rt-1" },
    );
    expect(basicReq.headers.Authorization).toBe(
      `Basic ${Buffer.from("cf+id:sec%3Aret").toString("base64")}`,
    );
    expect(basicReq.body.get("client_id")).toBeNull();
    expect(basicReq.body.get("client_secret")).toBeNull();
    expect(basicReq.body.get("refresh_token")).toBe("rt-1");

    const postReq = buildCloudflareTokenEndpointRequest(
      {
        clientId: "cf-post-id",
        clientSecret: "cf-post-secret",
        tokenEndpointAuth: { method: "client_secret_post" },
      },
      { token: "tok-1" },
    );
    expect(postReq.headers.Authorization).toBeUndefined();
    expect(postReq.body.get("client_id")).toBe("cf-post-id");
    expect(postReq.body.get("client_secret")).toBe("cf-post-secret");
    expect(postReq.body.get("token")).toBe("tok-1");

    const noneReq = buildCloudflareTokenEndpointRequest(
      {
        clientId: "cf-public-id",
        tokenEndpointAuth: { method: "none" },
      },
      { grant_type: "refresh_token", refresh_token: "rt-2" },
    );
    expect(noneReq.headers.Authorization).toBeUndefined();
    expect(noneReq.body.get("client_id")).toBe("cf-public-id");
    expect(noneReq.body.get("client_secret")).toBeNull();
    expect(noneReq.body.get("refresh_token")).toBe("rt-2");
  });

  it("parses Cloudflare R2 bucket usage payloads into normalized byte and object totals", () => {
    const parsed = parseCloudflareR2Usage("media-bucket", {
      end: "2026-12-12T04:30:00.000Z",
      payloadSize: "1048576",
      metadataSize: "2048",
      objectCount: "42",
      uploadCount: "2",
      infrequentAccessPayloadSize: "524288",
      infrequentAccessMetadataSize: "1024",
      infrequentAccessObjectCount: "8",
      infrequentAccessUploadCount: "1",
    });

    expect(parsed).toEqual({
      bucketName: "media-bucket",
      asOf: "2026-12-12T04:30:00.000Z",
      payloadSizeBytes: 1048576,
      metadataSizeBytes: 2048,
      objectCount: 42,
      uploadCount: 2,
      infrequentAccessPayloadSizeBytes: 524288,
      infrequentAccessMetadataSizeBytes: 1024,
      infrequentAccessObjectCount: 8,
      infrequentAccessUploadCount: 1,
      totalStorageBytes: 1575936,
      totalObjectCount: 50,
    });
  });

  it("handles GET/DELETE /api/v1/cloudflare/status", async () => {
    const { GET, DELETE } = await import("@/app/api/v1/cloudflare/status/route");

    mockRequireTenantContext.mockRejectedValueOnce(
      new AuthenticationError("Authentication required"),
    );
    const unauth = await GET(new Request("http://localhost:3000/api/v1/cloudflare/status"));
    expect(unauth.status).toBe(401);

    const workspaceId = new mongoose.Types.ObjectId();
    mockRequireTenantContext.mockResolvedValue({
      user: { id: "user-1", email: "user@example.com", name: "User", emailVerified: true },
      workspaceId,
      workspaceIdStr: workspaceId.toString(),
    });
    mockGetCloudflareOAuthStatus.mockResolvedValueOnce({
      configured: true,
      connected: true,
      email: "cf@example.com",
      accounts: [{ id: "0123456789abcdef0123456789abcdef", name: "Main Account" }],
    });

    const okGet = await GET(new Request("http://localhost:3000/api/v1/cloudflare/status"));
    expect(okGet.status).toBe(200);
    expect(okGet.headers.get("Cache-Control")).toBe("no-store");
    const getBody = (await okGet.json()) as { ok: boolean; data: { connected: boolean } };
    expect(getBody.ok).toBe(true);
    expect(getBody.data.connected).toBe(true);

    mockDisconnectCloudflareOAuth.mockResolvedValueOnce({ disconnected: true });
    const okDelete = await DELETE(
      new Request("http://localhost:3000/api/v1/cloudflare/status", { method: "DELETE" }),
    );
    expect(okDelete.status).toBe(200);
    expect(mockDisconnectCloudflareOAuth).toHaveBeenCalledWith("user-1");
  });

  it("handles GET/POST /api/v1/cloudflare/buckets and GET usage route", async () => {
    const { GET, POST } = await import("@/app/api/v1/cloudflare/buckets/route");
    const usageRoute = await import("@/app/api/v1/cloudflare/buckets/[bucket]/usage/route");

    const workspaceId = new mongoose.Types.ObjectId();
    mockRequireTenantContext.mockResolvedValue({
      user: { id: "user-1", email: "user@example.com", name: "User", emailVerified: true },
      workspaceId,
      workspaceIdStr: workspaceId.toString(),
    });

    const missingAccountRes = await GET(
      new Request("http://localhost:3000/api/v1/cloudflare/buckets"),
    );
    expect(missingAccountRes.status).toBe(400);

    mockListCloudflareR2Buckets.mockResolvedValueOnce({
      accountId: "0123456789abcdef0123456789abcdef",
      s3Endpoint: "https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com",
      buckets: [{ name: "assets", s3Endpoint: "https://example.r2.cloudflarestorage.com" }],
      summary: {
        bucketCount: 1,
        totalStorageBytes: 1024,
        totalObjectCount: 2,
        totalStandardBytes: 1024,
        totalInfrequentAccessBytes: 0,
      },
    });

    const listRes = await GET(
      new Request(
        "http://localhost:3000/api/v1/cloudflare/buckets?accountId=0123456789abcdef0123456789abcdef&includeUsage=true",
      ),
    );
    expect(listRes.status).toBe(200);
    expect(mockListCloudflareR2Buckets).toHaveBeenCalledWith(
      "user-1",
      "0123456789abcdef0123456789abcdef",
      { includeUsage: true },
    );

    const invalidNamePost = await POST(
      new Request("http://localhost:3000/api/v1/cloudflare/buckets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: "0123456789abcdef0123456789abcdef",
          name: "INVALID_BUCKET_!",
        }),
      }),
    );
    expect(invalidNamePost.status).toBe(400);

    mockCreateCloudflareR2Bucket.mockResolvedValueOnce({
      bucket: { name: "dockmore-media", storageClass: "Standard" },
      s3Endpoint: "https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com",
    });

    const okPost = await POST(
      new Request("http://localhost:3000/api/v1/cloudflare/buckets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: "0123456789abcdef0123456789abcdef",
          name: "dockmore-media",
          locationHint: "weur",
          storageClass: "Standard",
          jurisdiction: "eu",
        }),
      }),
    );
    expect(okPost.status).toBe(201);
    expect(mockCreateCloudflareR2Bucket).toHaveBeenCalledWith({
      userId: "user-1",
      workspaceId,
      accountId: "0123456789abcdef0123456789abcdef",
      name: "dockmore-media",
      locationHint: "weur",
      storageClass: "Standard",
      jurisdiction: "eu",
    });

    mockGetCloudflareR2BucketUsage.mockResolvedValueOnce({
      bucketName: "dockmore-media",
      totalStorageBytes: 4096,
      totalObjectCount: 3,
    });
    const usageRes = await usageRoute.GET(
      new Request(
        "http://localhost:3000/api/v1/cloudflare/buckets/dockmore-media/usage?accountId=0123456789abcdef0123456789abcdef",
      ),
      { params: Promise.resolve({ bucket: "dockmore-media" }) },
    );
    expect(usageRes.status).toBe(200);
    expect(mockGetCloudflareR2BucketUsage).toHaveBeenCalledWith(
      "user-1",
      "0123456789abcdef0123456789abcdef",
      "dockmore-media",
    );
  });
});

import mongoose from "mongoose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthenticationError } from "@/lib/errors";
import { CLOUDFLARE_R2_FREE_TIER_BYTES, computeR2RemainingStorage } from "@/lib/utils/r2-storage";
import { updateConnectionSchema } from "@/lib/validation/schemas";
import {
  CloudflareR2OAuthAdapter,
  encodeCloudflareR2ObjectKey,
} from "@/providers/cloudflare-r2/cloudflare-r2.adapter";

const mockRequireTenantContext = vi.fn();
const mockConnectBucket = vi.fn();

vi.mock("@/lib/authorization/tenant", () => ({
  requireTenantContext: (...args: unknown[]) => mockRequireTenantContext(...args),
}));

vi.mock("@/modules/cloudflare/cloudflare-r2.service", async () => {
  const actual = await vi.importActual<typeof import("@/modules/cloudflare/cloudflare-r2.service")>(
    "@/modules/cloudflare/cloudflare-r2.service",
  );
  return {
    ...actual,
    connectCloudflareR2BucketViaOAuth: (...args: unknown[]) => mockConnectBucket(...args),
  };
});

describe("Cloudflare R2 OAuth Storage Adapter", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("encodes object key segments while preserving literal slash separators", () => {
    expect(encodeCloudflareR2ObjectKey("/folder name/my file+1.txt")).toBe(
      "folder%20name/my%20file%2B1.txt",
    );
    expect(encodeCloudflareR2ObjectKey("a/b/c.json")).toBe("a/b/c.json");
  });

  it("lists folders from result_info.delimited, files from result, skips self marker, and paginates", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          result: [
            { key: "assets/", size: 0 },
            {
              key: "assets/logo.png",
              size: 1234,
              etag: '"abc123"',
              last_modified: "2026-12-26T10:00:00Z",
              http_metadata: { contentType: "image/png" },
            },
          ],
          result_info: {
            delimited: ["assets/icons/"],
            is_truncated: true,
            cursor: "cursor-next-1",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const adapter = new CloudflareR2OAuthAdapter(
      { accessToken: "cf-tok", expiryDate: Date.now() + 3600_000 },
      { accountId: "acc123456789", bucket: "osint-db" },
    );

    const page = await adapter.listFiles({ parentId: "assets/", pageSize: 50 });
    expect(page.nextPageToken).toBe("cursor-next-1");
    expect(page.items).toHaveLength(2);
    expect(page.items[0]).toMatchObject({
      providerFileId: "assets/icons/",
      name: "icons",
      isFolder: true,
    });
    expect(page.items[1]).toMatchObject({
      providerFileId: "assets/logo.png",
      name: "logo.png",
      isFolder: false,
      size: 1234,
      mimeType: "image/png",
      etag: "abc123",
    });

    const calledUrl = String(fetchMock.mock.calls[0][0]);
    expect(calledUrl).toContain("/accounts/acc123456789/r2/buckets/osint-db/objects?");
    expect(calledUrl).toContain("prefix=assets%2F");
    expect(calledUrl).toContain("delimiter=%2F");
  });

  it("reports real usedBytes on getQuota/testConnection without fabricating totalBytes", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          result: {
            payloadSize: "1000",
            metadataSize: "200",
            infrequentAccessPayloadSize: "300",
            infrequentAccessMetadataSize: "50",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    const adapter = new CloudflareR2OAuthAdapter(
      { accessToken: "cf-tok", expiryDate: Date.now() + 3600_000, email: "user@example.com" },
      { accountId: "acc123456789", bucket: "dockmore-2" },
    );

    const result = await adapter.testConnection();
    expect(result.ok).toBe(true);
    expect(result.quota).toEqual({ available: true, usedBytes: 1550 });
    expect("totalBytes" in (result.quota ?? {})).toBe(false);
  });

  it("keeps OAuth tokens strictly server-side for initUpload and getDownloadAccess", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(
      new Response("hello r2", {
        status: 200,
        headers: {
          "Content-Type": "text/plain",
          "Content-Length": "8",
          ETag: '"etag1"',
        },
      }),
    ) as unknown as typeof fetch;

    const adapter = new CloudflareR2OAuthAdapter(
      { accessToken: "cf-secret-token", expiryDate: Date.now() + 3600_000 },
      { accountId: "acc123456789", bucket: "osint-db" },
    );

    const init = await adapter.initUpload({
      parentId: "docs",
      fileName: "report.pdf",
      mimeType: "application/pdf",
      size: 100,
    });
    expect(init.strategy).toBe("server");
    expect(init.providerFileId).toBe("docs/report.pdf");
    expect(init.uploadUrl).toBeUndefined();

    const dl = await adapter.getDownloadAccess("docs/hello.txt");
    expect(dl.mode).toBe("stream");
    expect(dl.url).toBeUndefined();
    expect(dl.streamResult?.mimeType).toBe("text/plain");
  });

  it("sends cf-r2-jurisdiction header and preserves slashes on uploadStream and deleteItem", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, result: {} }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, result: {} }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    global.fetch = fetchMock as unknown as typeof fetch;

    const adapter = new CloudflareR2OAuthAdapter(
      { accessToken: "cf-tok", expiryDate: Date.now() + 3600_000 },
      { accountId: "acc123456789", bucket: "eu-bucket", jurisdiction: "eu" },
    );

    await adapter.uploadStream({
      parentId: "sub folder",
      fileName: "my file.txt",
      mimeType: "text/plain",
      stream: Buffer.from("abc"),
    });

    expect(String(fetchMock.mock.calls[0][0])).toContain("/objects/sub%20folder/my%20file.txt");
    expect((fetchMock.mock.calls[0][1] as RequestInit).headers).toMatchObject({
      "cf-r2-jurisdiction": "eu",
    });

    await adapter.deleteItem("sub folder/my file.txt");
    expect((fetchMock.mock.calls[1][1] as RequestInit).method).toBe("DELETE");
    expect((fetchMock.mock.calls[1][1] as RequestInit).headers).toMatchObject({
      "cf-r2-jurisdiction": "eu",
    });
  });

  it("enforces auth and validation on POST /api/v1/cloudflare/buckets/connect", async () => {
    const { POST } = await import("@/app/api/v1/cloudflare/buckets/connect/route");

    mockRequireTenantContext.mockRejectedValueOnce(new AuthenticationError("Auth required"));
    const unauth = await POST(
      new Request("http://localhost:3000/api/v1/cloudflare/buckets/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: "acc123456789", bucket: "osint-db" }),
      }),
    );
    expect(unauth.status).toBe(401);

    const workspaceId = new mongoose.Types.ObjectId();
    mockRequireTenantContext.mockResolvedValue({
      user: { id: "user-1", email: "user@example.com", name: "User", emailVerified: true },
      workspaceId,
      workspaceIdStr: workspaceId.toString(),
    });

    const invalid = await POST(
      new Request("http://localhost:3000/api/v1/cloudflare/buckets/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: "acc123456789", bucket: "BAD_NAME!" }),
      }),
    );
    expect(invalid.status).toBe(400);

    mockConnectBucket.mockResolvedValueOnce({
      connection: { id: "conn-1", name: "Cloudflare R2 (osint-db)" },
      testResult: { ok: true, message: "Connected" },
    });

    const ok = await POST(
      new Request("http://localhost:3000/api/v1/cloudflare/buckets/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: "acc123456789",
          bucket: "osint-db",
          jurisdiction: "default",
        }),
      }),
    );
    expect(ok.status).toBe(201);
    expect(mockConnectBucket).toHaveBeenCalledWith({
      userId: "user-1",
      workspaceId,
      accountId: "acc123456789",
      bucket: "osint-db",
      jurisdiction: "default",
    });
  });

  it("computes R2 remaining storage for 10 GB Free Tier, custom budgets, and overage", () => {
    const free = computeR2RemainingStorage({ usedBytes: 1024 ** 3 });
    expect(free).toEqual({
      mode: "free_tier",
      usedBytes: 1024 ** 3,
      limitBytes: CLOUDFLARE_R2_FREE_TIER_BYTES,
      remainingBytes: 9 * 1024 ** 3,
      overLimitBytes: 0,
      percent: 10,
    });

    const freeOver = computeR2RemainingStorage({ usedBytes: 12 * 1024 ** 3 });
    expect(freeOver.remainingBytes).toBe(0);
    expect(freeOver.overLimitBytes).toBe(2 * 1024 ** 3);
    expect(freeOver.percent).toBe(100);

    const custom = computeR2RemainingStorage({
      usedBytes: 10 * 1024 ** 3,
      customBudgetBytes: 50 * 1024 ** 3,
    });
    expect(custom).toEqual({
      mode: "custom_budget",
      usedBytes: 10 * 1024 ** 3,
      limitBytes: 50 * 1024 ** 3,
      remainingBytes: 40 * 1024 ** 3,
      overLimitBytes: 0,
      percent: 20,
    });

    const customOver = computeR2RemainingStorage({
      usedBytes: 60 * 1024 ** 3,
      customBudgetBytes: 50 * 1024 ** 3,
    });
    expect(customOver.remainingBytes).toBe(0);
    expect(customOver.overLimitBytes).toBe(10 * 1024 ** 3);
    expect(customOver.percent).toBe(100);
  });

  it("validates storageBudgetBytes in updateConnectionSchema", () => {
    expect(updateConnectionSchema.parse({ storageBudgetBytes: 53687091200 })).toEqual({
      storageBudgetBytes: 53687091200,
    });
    expect(updateConnectionSchema.parse({ storageBudgetBytes: null })).toEqual({
      storageBudgetBytes: null,
    });
    expect(updateConnectionSchema.safeParse({ storageBudgetBytes: 0 }).success).toBe(false);
    expect(updateConnectionSchema.safeParse({ storageBudgetBytes: -1024 }).success).toBe(false);
  });
});

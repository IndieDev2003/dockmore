import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BoxAdapter, encodeBoxId, parseBoxId } from "@/providers/box/box.adapter";

function mockJson(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("BoxAdapter", () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env.BOX_CLIENT_ID = "box_client";
    process.env.BOX_CLIENT_SECRET = "box_secret";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("handles typed file/folder IDs, unlimited enterprise quota, and event sync", async () => {
    expect(parseBoxId(undefined)).toEqual({ type: "folder", rawId: "0" });
    expect(parseBoxId("folder:42")).toEqual({ type: "folder", rawId: "42" });
    expect(encodeBoxId("file", "99")).toBe("file:99");

    const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/2.0/users/me")) {
        return mockJson({
          id: "u1",
          name: "Box User",
          login: "user@box.test",
          space_amount: -1,
          space_used: 4096,
        });
      }
      if (url.includes("/2.0/folders/0/items")) {
        return mockJson({
          total_count: 2,
          entries: [
            { id: "10", type: "folder", name: "Contracts", parent: { id: "0" } },
            { id: "20", type: "file", name: "msa.pdf", size: 1024, parent: { id: "0" } },
          ],
        });
      }
      if (url.includes("/2.0/files/20/copy")) {
        return mockJson({ id: "21", type: "file", name: "msa-copy.pdf", parent: { id: "10" } });
      }
      if (url.includes("/2.0/folders/10") && init?.method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      if (url.includes("/2.0/events?stream_type=changes&stream_position=now")) {
        return mockJson({ next_stream_position: "123456" });
      }
      if (url.includes("/2.0/events?stream_type=changes&stream_position=123456")) {
        return mockJson({
          next_stream_position: "123457",
          chunk_size: 1,
          entries: [
            {
              event_id: "evt-1",
              event_type: "ITEM_TRASH",
              source: { id: "20", type: "file", name: "msa.pdf", item_status: "trashed" },
            },
          ],
        });
      }
      return mockJson({}, 404);
    });
    global.fetch = fetchMock as typeof fetch;

    const adapter = new BoxAdapter({
      accessToken: "box-token",
      refreshToken: "box-refresh",
      expiryDate: Date.now() + 3600_000,
    });

    const testRes = await adapter.testConnection();
    expect(testRes.ok).toBe(true);
    expect(testRes.quota).toEqual({
      available: true,
      usedBytes: 4096,
      totalBytes: undefined,
      freeBytes: undefined,
    });

    const listed = await adapter.listFiles();
    expect(listed.items.map((i) => i.providerFileId)).toEqual(["folder:10", "file:20"]);

    const copied = await adapter.nativeCopy("file:20", "folder:10", "msa-copy.pdf");
    expect(copied.providerFileId).toBe("file:21");
    expect(copied.parentId).toBe("folder:10");

    await adapter.deleteItem("folder:10");

    const cursor = await adapter.getStartSyncCursor();
    expect(cursor).toBe("123456");

    const changes = await adapter.listChanges(cursor);
    expect(changes.changes).toEqual([
      { providerFileId: "file:20", removed: true, file: undefined },
    ]);
  });

  it("serializes rotating refresh tokens under concurrency and keeps upload/download server-side", async () => {
    let tokenRefreshes = 0;
    const refreshedPayloads: Array<{ refreshToken: string }> = [];
    const fetchMock = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url === "https://api.box.com/oauth2/token") {
        tokenRefreshes += 1;
        return mockJson({
          access_token: `access-${tokenRefreshes}`,
          refresh_token: `rotated-refresh-${tokenRefreshes}`,
          expires_in: 3600,
        });
      }
      if (url.includes("/2.0/users/me")) {
        return mockJson({ space_amount: 10_000, space_used: 2500 });
      }
      if (url.includes("https://upload.box.com/api/2.0/files/content")) {
        return mockJson({
          entries: [{ id: "77", type: "file", name: "hello.txt", size: 5, parent: { id: "0" } }],
        });
      }
      if (
        url.includes("/2.0/files/77?") ||
        url.endsWith(
          "/2.0/files/77?fields=id,type,name,size,created_at,modified_at,etag,sha1,parent,item_status",
        )
      ) {
        return mockJson({
          id: "77",
          type: "file",
          name: "hello.txt",
          size: 5,
          parent: { id: "0" },
        });
      }
      if (url.endsWith("/2.0/files/77/content")) {
        return new Response("hello", { status: 200 });
      }
      return mockJson({}, 404);
    });
    global.fetch = fetchMock as typeof fetch;

    const adapter = new BoxAdapter(
      {
        accessToken: "expired",
        refreshToken: "initial-refresh",
        expiryDate: Date.now() - 5000,
      },
      {
        onTokensRefreshed: (updated) => {
          refreshedPayloads.push({ refreshToken: updated.refreshToken });
        },
      },
    );

    await Promise.all([adapter.getQuota(), adapter.getQuota()]);
    expect(tokenRefreshes).toBe(1);
    expect(refreshedPayloads).toEqual([{ refreshToken: "rotated-refresh-1" }]);

    const init = await adapter.initUpload({
      fileName: "hello.txt",
      mimeType: "text/plain",
      size: 5,
    });
    expect(init.strategy).toBe("server");

    const uploaded = await adapter.uploadStream({
      fileName: "hello.txt",
      mimeType: "text/plain",
      stream: Readable.from(Buffer.from("hello")),
    });
    expect(uploaded.providerFileId).toBe("file:77");

    const dl = await adapter.getDownloadAccess("file:77");
    expect(dl.mode).toBe("stream");
    expect(dl.streamResult?.name).toBe("hello.txt");
  });
});

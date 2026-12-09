import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DropboxAdapter } from "@/providers/dropbox/dropbox.adapter";

function mockJsonResponse(body: unknown, status = 200, headers?: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

describe("DropboxAdapter", () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env.DROPBOX_CLIENT_ID = "dbx_client";
    process.env.DROPBOX_CLIENT_SECRET = "dbx_secret";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("tests connection, lists files, manages folders/items, quota, and sync cursors", async () => {
    const fetchMock = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.endsWith("/2/users/get_current_account")) {
        return mockJsonResponse({ email: "user@dropbox.test", account_id: "dbid:123" });
      }
      if (url.endsWith("/2/users/get_space_usage")) {
        return mockJsonResponse({ used: 500, allocation: { allocated: 2000 } });
      }
      if (url.endsWith("/2/files/list_folder")) {
        return mockJsonResponse({
          entries: [
            { ".tag": "folder", name: "Docs", path_lower: "/docs" },
            {
              ".tag": "file",
              name: "report.pdf",
              path_lower: "/docs/report.pdf",
              size: 1234,
              rev: "rev1",
            },
          ],
          cursor: "cursor-next",
          has_more: true,
        });
      }
      if (url.endsWith("/2/files/create_folder_v2")) {
        return mockJsonResponse({
          metadata: { ".tag": "folder", name: "Invoices", path_lower: "/invoices" },
        });
      }
      if (url.endsWith("/2/files/move_v2")) {
        return mockJsonResponse({
          metadata: { ".tag": "file", name: "renamed.pdf", path_lower: "/docs/renamed.pdf" },
        });
      }
      if (url.endsWith("/2/files/copy_v2")) {
        return mockJsonResponse({
          metadata: { ".tag": "file", name: "copy.pdf", path_lower: "/archive/copy.pdf" },
        });
      }
      if (url.endsWith("/2/files/delete_v2")) {
        return mockJsonResponse({ metadata: { ".tag": "file", name: "renamed.pdf" } });
      }
      if (url.endsWith("/2/files/search_v2")) {
        return mockJsonResponse({
          matches: [
            { metadata: { metadata: { ".tag": "file", name: "hit.txt", path_lower: "/hit.txt" } } },
          ],
        });
      }
      if (url.endsWith("/2/files/list_folder/get_latest_cursor")) {
        return mockJsonResponse({ cursor: "sync-cursor-0" });
      }
      if (url.endsWith("/2/files/list_folder/continue")) {
        return mockJsonResponse({
          entries: [{ ".tag": "deleted", name: "old.txt", path_lower: "/old.txt" }],
          cursor: "sync-cursor-1",
          has_more: false,
        });
      }
      return mockJsonResponse({}, 404);
    });
    global.fetch = fetchMock as typeof fetch;

    const adapter = new DropboxAdapter({
      accessToken: "valid-token",
      refreshToken: "refresh-token",
      expiryDate: Date.now() + 3600_000,
    });

    const testRes = await adapter.testConnection();
    expect(testRes.ok).toBe(true);
    expect(testRes.accountLabel).toBe("user@dropbox.test");
    expect(testRes.quota).toEqual({
      available: true,
      usedBytes: 500,
      totalBytes: 2000,
      freeBytes: 1500,
    });

    const listRes = await adapter.listFiles();
    expect(listRes.items).toHaveLength(2);
    expect(listRes.items[1]?.parentId).toBe("/docs");
    expect(listRes.nextPageToken).toBe("cursor-next");

    const folder = await adapter.createFolder("Invoices");
    expect(folder.providerFileId).toBe("/invoices");
    expect(folder.isFolder).toBe(true);

    const renamed = await adapter.renameItem("/docs/report.pdf", "renamed.pdf");
    expect(renamed.providerFileId).toBe("/docs/renamed.pdf");

    const copied = await adapter.nativeCopy("/docs/renamed.pdf", "/archive", "copy.pdf");
    expect(copied.providerFileId).toBe("/archive/copy.pdf");

    await adapter.deleteItem("/docs/renamed.pdf");

    const search = await adapter.searchFiles("hit");
    expect(search).toHaveLength(1);

    const cursor = await adapter.getStartSyncCursor();
    expect(cursor).toBe("sync-cursor-0");

    const changes = await adapter.listChanges(cursor);
    expect(changes.changes).toEqual([
      { providerFileId: "/old.txt", removed: true, file: undefined },
    ]);
    expect(changes.nextCursor).toBe("sync-cursor-1");
    expect(changes.hasMore).toBe(false);
  });

  it("handles server-only upload/download streams and single-flight token refresh", async () => {
    let tokenCalls = 0;
    const onTokensRefreshed = vi.fn();
    const fetchMock = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.endsWith("/oauth2/token")) {
        tokenCalls += 1;
        return mockJsonResponse({
          access_token: "fresh-dbx-token",
          expires_in: 3600,
        });
      }
      if (url.endsWith("/2/files/upload")) {
        return mockJsonResponse({
          ".tag": "file",
          name: "hello.txt",
          path_lower: "/hello.txt",
          size: 5,
        });
      }
      if (url.endsWith("/2/files/download")) {
        return new Response("hello", {
          status: 200,
          headers: {
            "dropbox-api-result": JSON.stringify({ name: "hello.txt", size: 5, rev: "r1" }),
          },
        });
      }
      if (url.endsWith("/2/users/get_space_usage")) {
        return mockJsonResponse({ used: 10, allocation: { allocated: 100 } });
      }
      return mockJsonResponse({}, 404);
    });
    global.fetch = fetchMock as typeof fetch;

    const adapter = new DropboxAdapter(
      {
        accessToken: "expired",
        refreshToken: "refresh-token",
        expiryDate: Date.now() - 5000,
      },
      { onTokensRefreshed },
    );

    const [q1, q2] = await Promise.all([adapter.getQuota(), adapter.getQuota()]);
    expect(q1.usedBytes).toBe(10);
    expect(q2.usedBytes).toBe(10);
    expect(tokenCalls).toBe(1);
    expect(onTokensRefreshed).toHaveBeenCalledTimes(1);

    const initRes = await adapter.initUpload({
      fileName: "hello.txt",
      mimeType: "text/plain",
      size: 5,
    });
    expect(initRes.strategy).toBe("server");

    const uploaded = await adapter.uploadStream({
      fileName: "hello.txt",
      mimeType: "text/plain",
      stream: Readable.from(Buffer.from("hello")),
    });
    expect(uploaded.providerFileId).toBe("/hello.txt");

    const dl = await adapter.getDownloadAccess("/hello.txt");
    expect(dl.mode).toBe("stream");
    expect(dl.streamResult?.name).toBe("hello.txt");
  });
});

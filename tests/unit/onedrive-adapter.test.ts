import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OneDriveAdapter } from "@/providers/onedrive/onedrive.adapter";

function mockJson(body: unknown, status = 200, headers?: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

describe("OneDriveAdapter", () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env.MICROSOFT_CLIENT_ID = "ms_client";
    process.env.MICROSOFT_CLIENT_SECRET = "ms_secret";
    process.env.MICROSOFT_TENANT_ID = "common";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("supports drive listing, quota, async copy polling, and Graph delta sync", async () => {
    const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/me/drive")) {
        return mockJson({
          id: "drv-1",
          owner: { user: { email: "alex@onedrive.test" } },
          quota: { used: 1000, total: 5000, remaining: 4000 },
        });
      }
      if (url.includes("/me/drive/root/children")) {
        return mockJson({
          value: [
            { id: "fld-1", name: "Work", folder: { childCount: 2 } },
            {
              id: "fil-1",
              name: "deck.pptx",
              size: 2048,
              file: { mimeType: "application/vnd.ms-powerpoint" },
            },
          ],
          "@odata.nextLink": "https://graph.microsoft.com/v1.0/me/drive/root/children?$skiptoken=2",
        });
      }
      if (url.endsWith("/me/drive/root?$select=id")) {
        return mockJson({ id: "root-item-id" });
      }
      if (url.endsWith("/me/drive/items/fil-1/copy")) {
        return new Response(null, {
          status: 202,
          headers: { location: "https://graph.microsoft.com/v1.0/monitor/job-1" },
        });
      }
      if (url === "https://graph.microsoft.com/v1.0/monitor/job-1") {
        return mockJson({ status: "completed", resourceId: "fil-copy-1" });
      }
      if (url.endsWith("/me/drive/items/fil-copy-1")) {
        return mockJson({ id: "fil-copy-1", name: "deck-copy.pptx", size: 2048, file: {} });
      }
      if (url.endsWith("/me/drive/items/fil-1") && init?.method === "PATCH") {
        return mockJson({ id: "fil-1", name: "renamed.pptx", size: 2048, file: {} });
      }
      if (url.endsWith("/me/drive/items/fil-1") && init?.method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      if (url.includes("/me/drive/root/delta?token=latest")) {
        return mockJson({
          "@odata.deltaLink": "https://graph.microsoft.com/v1.0/me/drive/root/delta?token=abc",
        });
      }
      if (url === "https://graph.microsoft.com/v1.0/me/drive/root/delta?token=abc") {
        return mockJson({
          value: [{ id: "fil-2", name: "gone.txt", deleted: { state: "deleted" } }],
          "@odata.deltaLink": "https://graph.microsoft.com/v1.0/me/drive/root/delta?token=def",
        });
      }
      return mockJson({}, 404);
    });
    global.fetch = fetchMock as typeof fetch;

    const adapter = new OneDriveAdapter({
      accessToken: "ms-token",
      refreshToken: "ms-refresh",
      expiryDate: Date.now() + 3600_000,
    });

    const testRes = await adapter.testConnection();
    expect(testRes.ok).toBe(true);
    expect(testRes.accountLabel).toBe("alex@onedrive.test");
    expect(testRes.quota?.totalBytes).toBe(5000);

    const listRes = await adapter.listFiles();
    expect(listRes.items).toHaveLength(2);
    expect(listRes.nextPageToken).toContain("graph.microsoft.com");

    const copied = await adapter.nativeCopy("fil-1", undefined, "deck-copy.pptx");
    expect(copied.providerFileId).toBe("fil-copy-1");

    const renamed = await adapter.renameItem("fil-1", "renamed.pptx");
    expect(renamed.name).toBe("renamed.pptx");

    await adapter.deleteItem("fil-1");

    const cursor = await adapter.getStartSyncCursor();
    const changes = await adapter.listChanges(cursor);
    expect(changes.changes).toEqual([{ providerFileId: "fil-2", removed: true, file: undefined }]);
    expect(changes.hasMore).toBe(false);
  });

  it("enforces server-streamed upload/download and refreshes expired tokens", async () => {
    const onTokensRefreshed = vi.fn();
    const fetchMock = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.includes("login.microsoftonline.com")) {
        return mockJson({
          access_token: "fresh-ms-token",
          refresh_token: "fresh-ms-refresh",
          expires_in: 3600,
        });
      }
      if (url.includes(":/note.txt:/content")) {
        return mockJson({
          id: "fil-note",
          name: "note.txt",
          size: 4,
          file: { mimeType: "text/plain" },
        });
      }
      if (url.endsWith("/me/drive/items/fil-note")) {
        return mockJson({
          id: "fil-note",
          name: "note.txt",
          size: 4,
          file: { mimeType: "text/plain" },
        });
      }
      if (url.endsWith("/me/drive/items/fil-note/content")) {
        return new Response("note", { status: 200 });
      }
      return mockJson({}, 404);
    });
    global.fetch = fetchMock as typeof fetch;

    const adapter = new OneDriveAdapter(
      {
        accessToken: "expired",
        refreshToken: "old-refresh",
        expiryDate: Date.now() - 1000,
      },
      { onTokensRefreshed },
    );

    const init = await adapter.initUpload({
      fileName: "note.txt",
      mimeType: "text/plain",
      size: 4,
    });
    expect(init.strategy).toBe("server");

    const uploaded = await adapter.uploadStream({
      fileName: "note.txt",
      mimeType: "text/plain",
      stream: Readable.from(Buffer.from("note")),
    });
    expect(uploaded.providerFileId).toBe("fil-note");
    expect(onTokensRefreshed).toHaveBeenCalledTimes(1);

    const dl = await adapter.getDownloadAccess("fil-note");
    expect(dl.mode).toBe("stream");
    expect(dl.streamResult?.name).toBe("note.txt");
  });
});

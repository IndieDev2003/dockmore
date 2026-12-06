import type { drive_v3 } from "@googleapis/drive";
import { describe, expect, it, vi } from "vitest";
import {
  GoogleDriveAdapter,
  generatePkcePair,
} from "@/providers/google-drive/google-drive.adapter";

function createMockDrive() {
  const mockClient = {
    about: {
      get: vi.fn(async () => ({
        data: {
          user: { emailAddress: "alex@example.com" },
          storageQuota: { usage: "5000", limit: "15000" },
        },
      })),
    },
    files: {
      list: vi.fn(async () => ({
        data: {
          nextPageToken: "next-tok",
          files: [
            {
              id: "folder-1",
              name: "Work",
              mimeType: "application/vnd.google-apps.folder",
              parents: ["root"],
              trashed: false,
            },
            {
              id: "file-1",
              name: "slides.pdf",
              mimeType: "application/pdf",
              size: "2048",
              parents: ["folder-1"],
              md5Checksum: "deadbeef",
              trashed: false,
            },
          ],
        },
      })),
      get: vi.fn(async () => ({
        data: {
          id: "file-1",
          name: "slides.pdf",
          mimeType: "application/pdf",
          size: "2048",
          md5Checksum: "deadbeef",
        },
      })),
      create: vi.fn(async () => ({
        data: {
          id: "folder-2",
          name: "Receipts",
          mimeType: "application/vnd.google-apps.folder",
        },
      })),
      update: vi.fn(async () => ({
        data: {
          id: "file-1",
          name: "slides-final.pdf",
          mimeType: "application/pdf",
          size: "2048",
        },
      })),
      delete: vi.fn(async () => ({ data: {} })),
      copy: vi.fn(async () => ({
        data: {
          id: "file-copy-1",
          name: "slides-copy.pdf",
          mimeType: "application/pdf",
          size: "2048",
        },
      })),
    },
    changes: {
      getStartPageToken: vi.fn(async () => ({ data: { startPageToken: "100" } })),
      list: vi.fn(async () => ({
        data: {
          newStartPageToken: "101",
          changes: [
            {
              fileId: "file-deleted",
              removed: true,
            },
            {
              fileId: "file-1",
              removed: false,
              file: { id: "file-1", name: "slides.pdf", mimeType: "application/pdf", size: "2048" },
            },
          ],
        },
      })),
    },
  };

  const adapter = new GoogleDriveAdapter(
    { refreshToken: "mock-refresh" },
    { driveClientOverride: mockClient as unknown as drive_v3.Drive },
  );

  return { adapter, mockClient };
}

describe("GoogleDriveAdapter", () => {
  it("generates distinct PKCE verifier and S256 challenge", () => {
    const pair = generatePkcePair();
    expect(pair.codeVerifier.length).toBeGreaterThan(30);
    expect(pair.codeChallenge.length).toBeGreaterThan(30);
    expect(pair.codeChallenge).not.toBe(pair.codeVerifier);
  });

  it("parses real storage quota on testConnection and getQuota", async () => {
    const { adapter } = createMockDrive();
    const result = await adapter.testConnection();
    expect(result.ok).toBe(true);
    expect(result.accountLabel).toBe("alex@example.com");
    expect(result.quota).toEqual({
      available: true,
      usedBytes: 5000,
      totalBytes: 15000,
      freeBytes: 10000,
    });
  });

  it("normalizes files, folders, and incremental changes", async () => {
    const { adapter } = createMockDrive();
    const listed = await adapter.listFiles();
    expect(listed.nextPageToken).toBe("next-tok");
    expect(listed.items[0]).toMatchObject({
      providerFileId: "folder-1",
      parentId: undefined,
      isFolder: true,
    });
    expect(listed.items[1]).toMatchObject({
      providerFileId: "file-1",
      parentId: "folder-1",
      size: 2048,
      checksum: "deadbeef",
    });

    const cursor = await adapter.getStartSyncCursor();
    expect(cursor).toBe("100");

    const changes = await adapter.listChanges(cursor);
    expect(changes.nextCursor).toBe("101");
    expect(changes.hasMore).toBe(false);
    expect(changes.changes[0]).toEqual({
      providerFileId: "file-deleted",
      removed: true,
      file: undefined,
    });
    expect(changes.changes[1]?.file?.name).toBe("slides.pdf");
  });
});

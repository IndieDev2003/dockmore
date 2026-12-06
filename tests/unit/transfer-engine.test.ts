import { Readable } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import {
  calculateTransferProgress,
  executeTransferWithAdapters,
  verifyTransferIntegrity,
} from "@/modules/transfers/transfer.service";
import type { ProviderFile, StorageProviderAdapter } from "@/providers/contracts/storage-provider";

function createFakeAdapter(overrides?: Partial<StorageProviderAdapter>): StorageProviderAdapter {
  return {
    provider: "s3",
    capabilities: {
      supportsFolders: true,
      supportsMultipartUpload: true,
      supportsResumableUpload: true,
      supportsNativeCopy: true,
      supportsMove: true,
      supportsSearch: false,
      supportsWebhooks: false,
      supportsSharing: false,
      supportsQuota: false,
    },
    testConnection: vi.fn(async () => ({ ok: true, message: "ok" })),
    listFiles: vi.fn(async () => ({ items: [] })),
    getMetadata: vi.fn(
      async (id: string): Promise<ProviderFile> => ({
        providerFileId: id,
        name: "demo.txt",
        mimeType: "text/plain",
        size: 11,
        isFolder: false,
        checksum: "a1b2c3d4",
      }),
    ),
    createFolder: vi.fn(),
    renameItem: vi.fn(),
    deleteItem: vi.fn(async () => undefined),
    initUpload: vi.fn(),
    uploadStream: vi.fn(async ({ fileName, onProgress }) => {
      onProgress?.(11);
      return {
        providerFileId: `dest/${fileName}`,
        name: fileName,
        mimeType: "text/plain",
        size: 11,
        isFolder: false,
        checksum: "a1b2c3d4",
      };
    }),
    getDownloadAccess: vi.fn(),
    downloadStream: vi.fn(async () => ({
      stream: Readable.from(Buffer.from("hello world")),
      name: "demo.txt",
      mimeType: "text/plain",
      size: 11,
    })),
    nativeCopy: vi.fn(async (_src, _parent, name) => ({
      providerFileId: `copy/${name}`,
      name,
      mimeType: "text/plain",
      size: 11,
      isFolder: false,
      checksum: "a1b2c3d4",
    })),
    getQuota: vi.fn(async () => ({ available: false })),
    ...overrides,
  };
}

describe("Cross-Cloud Transfer Engine", () => {
  it("calculates transfer progress bounded between 0 and 100", () => {
    expect(calculateTransferProgress(0, 100)).toBe(0);
    expect(calculateTransferProgress(50, 100)).toBe(50);
    expect(calculateTransferProgress(150, 100)).toBe(100);
    expect(calculateTransferProgress(10, undefined)).toBe(50);
  });

  it("detects size and checksum mismatches during destination verification", () => {
    expect(
      verifyTransferIntegrity({ size: 100, checksum: "abcd" }, { size: 100, checksum: "abcd" }).ok,
    ).toBe(true);

    expect(verifyTransferIntegrity({ size: 100 }, { size: 99 }).ok).toBe(false);

    expect(
      verifyTransferIntegrity({ size: 100, checksum: "abcd" }, { size: 100, checksum: "ef01" }).ok,
    ).toBe(false);
  });

  it("uses native copy for same-connection copies and does not delete source", async () => {
    const adapter = createFakeAdapter();
    const stages: string[] = [];

    const outcome = await executeTransferWithAdapters({
      operation: "copy",
      sameConnection: true,
      sourceAdapter: adapter,
      destinationAdapter: adapter,
      sourceFileId: "src/demo.txt",
      isCancelled: async () => false,
      onStageChange: async (u) => {
        stages.push(u.status);
      },
    });

    expect(outcome.partialCompletion).toBe(false);
    expect(adapter.nativeCopy).toHaveBeenCalledTimes(1);
    expect(adapter.deleteItem).not.toHaveBeenCalled();
    expect(stages).toContain("verifying");
    expect(stages[stages.length - 1]).toBe("completed");
  });

  it("streams cross-provider move and NEVER deletes source if destination verification fails", async () => {
    const sourceAdapter = createFakeAdapter();
    const destinationAdapter = createFakeAdapter({
      getMetadata: vi.fn(async () => ({
        providerFileId: "dest/demo.txt",
        name: "demo.txt",
        size: 5, // corrupted size mismatch!
        isFolder: false,
      })),
    });

    await expect(
      executeTransferWithAdapters({
        operation: "move",
        sameConnection: false,
        sourceAdapter,
        destinationAdapter,
        sourceFileId: "src/demo.txt",
        isCancelled: async () => false,
        onStageChange: async () => undefined,
      }),
    ).rejects.toThrow(/size mismatch/i);

    expect(sourceAdapter.deleteItem).not.toHaveBeenCalled();
  });

  it("reports partial completion when source deletion fails after verified copy, and resumes without re-copying", async () => {
    const sourceAdapter = createFakeAdapter({
      deleteItem: vi.fn(async () => {
        throw new Error("Temporary S3 delete error");
      }),
    });
    const destinationAdapter = createFakeAdapter();

    const firstAttempt = await executeTransferWithAdapters({
      operation: "move",
      sameConnection: false,
      sourceAdapter,
      destinationAdapter,
      sourceFileId: "src/demo.txt",
      isCancelled: async () => false,
      onStageChange: async () => undefined,
    });

    expect(firstAttempt.partialCompletion).toBe(true);
    expect(firstAttempt.warning).toMatch(/partially completed move/i);
    expect(destinationAdapter.uploadStream).toHaveBeenCalledTimes(1);

    // Retry with existingDestinationFileId: should NOT upload again, only complete source delete
    sourceAdapter.deleteItem = vi.fn(async () => undefined);
    const retryAttempt = await executeTransferWithAdapters({
      operation: "move",
      sameConnection: false,
      sourceAdapter,
      destinationAdapter,
      sourceFileId: "src/demo.txt",
      existingDestinationFileId: firstAttempt.destinationFile.providerFileId,
      isCancelled: async () => false,
      onStageChange: async () => undefined,
    });

    expect(retryAttempt.partialCompletion).toBe(false);
    expect(destinationAdapter.uploadStream).toHaveBeenCalledTimes(1); // still 1 — not re-copied!
    expect(sourceAdapter.deleteItem).toHaveBeenCalledTimes(1);
  });
});

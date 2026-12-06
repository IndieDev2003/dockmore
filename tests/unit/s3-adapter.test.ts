import type { S3Client } from "@aws-sdk/client-s3";
import { describe, expect, it, vi } from "vitest";
import {
  extractNameFromKey,
  extractParentFromKey,
  normalizeS3Key,
  normalizeS3Prefix,
  S3StorageAdapter,
} from "@/providers/s3/s3.adapter";

function createMockS3(sendImpl: (cmd: unknown) => Promise<unknown>) {
  const send = vi.fn(sendImpl);
  const adapter = new S3StorageAdapter(
    {
      endpoint: "https://s3.us-east-1.amazonaws.com",
      region: "us-east-1",
      bucket: "test-bucket",
      accessKeyId: "AKIA_TEST",
      secretAccessKey: "SECRET_TEST",
    },
    { send } as unknown as S3Client,
  );
  return { adapter, send };
}

describe("S3StorageAdapter", () => {
  it("normalizes keys and prefixes and rejects path traversal", () => {
    expect(normalizeS3Prefix(undefined)).toBe("");
    expect(normalizeS3Prefix("/photos/2026")).toBe("photos/2026/");
    expect(normalizeS3Key("/docs/file.pdf")).toBe("docs/file.pdf");
    expect(extractNameFromKey("docs/sub/report.pdf")).toBe("report.pdf");
    expect(extractNameFromKey("docs/sub/")).toBe("sub");
    expect(extractParentFromKey("docs/sub/report.pdf")).toBe("docs/sub/");
    expect(extractParentFromKey("report.pdf")).toBeUndefined();

    expect(() => normalizeS3Prefix("../secret")).toThrow(/Invalid folder path/i);
    expect(() => normalizeS3Key("a/../b")).toThrow(/Invalid object key/i);
  });

  it("tests connection with HeadBucket and falls back to ListObjectsV2", async () => {
    const { adapter, send } = createMockS3(async (cmd) => {
      const name = (cmd as { constructor: { name: string } }).constructor.name;
      if (name === "HeadBucketCommand") {
        throw new Error("HeadBucket forbidden");
      }
      return { Contents: [] };
    });

    const result = await adapter.testConnection();
    expect(result.ok).toBe(true);
    expect(result.quota?.available).toBe(false);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("lists folders and files normalized with parent relationships", async () => {
    const modified = new Date("2026-11-01T10:00:00Z");
    const { adapter } = createMockS3(async () => ({
      CommonPrefixes: [{ Prefix: "photos/" }],
      Contents: [{ Key: "notes.txt", Size: 120, LastModified: modified, ETag: '"abc123"' }],
      IsTruncated: true,
      NextContinuationToken: "tok-2",
    }));

    const res = await adapter.listFiles();
    expect(res.nextPageToken).toBe("tok-2");
    expect(res.items).toHaveLength(2);
    expect(res.items[0]).toMatchObject({
      providerFileId: "photos/",
      name: "photos",
      isFolder: true,
    });
    expect(res.items[1]).toMatchObject({
      providerFileId: "notes.txt",
      name: "notes.txt",
      isFolder: false,
      size: 120,
      etag: "abc123",
    });
  });

  it("copies and verifies destination before deleting source on rename", async () => {
    const calls: string[] = [];
    const { adapter } = createMockS3(async (cmd) => {
      const name = (cmd as { constructor: { name: string } }).constructor.name;
      calls.push(name);
      if (name === "HeadObjectCommand") {
        return { ContentLength: 42, ContentType: "text/plain", ETag: '"etag1"' };
      }
      return {};
    });

    const renamed = await adapter.renameItem("docs/old.txt", "new.txt");
    expect(renamed.providerFileId).toBe("docs/new.txt");
    expect(calls).toEqual(["CopyObjectCommand", "HeadObjectCommand", "DeleteObjectCommand"]);
  });

  it("honestly reports quota as unavailable", async () => {
    const { adapter } = createMockS3(async () => ({}));
    const quota = await adapter.getQuota();
    expect(quota).toEqual({ available: false });
  });
});

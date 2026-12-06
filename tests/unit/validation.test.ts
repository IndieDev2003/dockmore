import { describe, expect, it } from "vitest";
import {
  createConnectionSchema,
  createTransferSchema,
  safeNameSchema,
  searchQuerySchema,
} from "@/lib/validation/schemas";

describe("Validation Schemas", () => {
  it("rejects unsafe file names with traversal or control characters", () => {
    expect(safeNameSchema.safeParse(".").success).toBe(false);
    expect(safeNameSchema.safeParse("..").success).toBe(false);
    expect(safeNameSchema.safeParse("../etc/passwd").success).toBe(false);
    expect(safeNameSchema.safeParse("dir\\file.txt").success).toBe(false);
    expect(safeNameSchema.safeParse("bad\u0000name.txt").success).toBe(false);
    expect(safeNameSchema.safeParse("report-2026 (final).pdf").success).toBe(true);
  });

  it("validates S3 connection input", () => {
    const valid = createConnectionSchema.safeParse({
      provider: "s3",
      name: "My R2 Bucket",
      config: {
        endpoint: "https://acct.r2.cloudflarestorage.com",
        region: "auto",
        bucket: "my-bucket-01",
        accessKeyId: "AKIA1234",
        secretAccessKey: "SECRET5678",
        preset: "cloudflare_r2",
      },
    });
    expect(valid.success).toBe(true);

    const badBucket = createConnectionSchema.safeParse({
      provider: "s3",
      name: "Bad",
      config: {
        endpoint: "https://s3.amazonaws.com",
        region: "us-east-1",
        bucket: "INVALID_UPPERCASE",
        accessKeyId: "a",
        secretAccessKey: "b",
      },
    });
    expect(badBucket.success).toBe(false);
  });

  it("validates transfer and search schemas", () => {
    const transfer = createTransferSchema.safeParse({
      sourceConnectionId: "conn1",
      destinationConnectionId: "conn2",
      sourceFileId: "docs/file.pdf",
      operation: "move",
      idempotencyKey: "key-123",
    });
    expect(transfer.success).toBe(true);

    const search = searchQuerySchema.parse({
      q: "invoice",
      type: "pdf",
      page: "2",
      pageSize: "25",
    });
    expect(search.page).toBe(2);
    expect(search.pageSize).toBe(25);
    expect(search.type).toBe("pdf");
  });
});

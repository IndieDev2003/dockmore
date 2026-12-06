import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  decryptCredentials,
  encryptCredentials,
  rotateEncryptedCredentials,
} from "@/lib/crypto/encryption";

describe("AES-256-GCM Envelope Encryption", () => {
  const keyV1 = crypto.randomBytes(32).toString("base64");
  const keyV2 = crypto.randomBytes(32).toString("hex");
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.CREDENTIAL_ENCRYPTION_KEY = keyV1;
    process.env.CREDENTIAL_KEY_VERSION = "v1";
    delete process.env.CREDENTIAL_ENCRYPTION_KEYS;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("encrypts and decrypts provider credentials round-trip", () => {
    const aad = "dockmore:connection:user-1:conn-1";
    const secret = { accessKeyId: "AKIAEXAMPLE", secretAccessKey: "super-secret-key" };

    const encrypted = encryptCredentials(secret, aad);
    expect(encrypted).not.toContain("AKIAEXAMPLE");
    expect(encrypted).not.toContain("super-secret-key");

    const decrypted = decryptCredentials<typeof secret>(encrypted, aad);
    expect(decrypted).toEqual(secret);
  });

  it("rejects decryption when AAD context (user/connection ownership) differs", () => {
    const encrypted = encryptCredentials(
      { token: "refresh-123" },
      "dockmore:connection:user-a:conn-1",
    );
    expect(() => decryptCredentials(encrypted, "dockmore:connection:user-b:conn-1")).toThrow(
      /Failed to decrypt/i,
    );
  });

  it("rejects tampered ciphertext", () => {
    const aad = "dockmore:connection:user-1:conn-2";
    const encrypted = encryptCredentials({ secret: "abc" }, aad);
    const parsed = JSON.parse(encrypted);
    const tamperedBytes = Buffer.from(parsed.payload.data, "base64");
    tamperedBytes[0] = tamperedBytes[0] ^ 0xff;
    parsed.payload.data = tamperedBytes.toString("base64");

    expect(() => decryptCredentials(JSON.stringify(parsed), aad)).toThrow(/Failed to decrypt/i);
  });

  it("supports versioned key rotation from v1 to v2", () => {
    const aad = "dockmore:connection:user-1:conn-3";
    const encryptedV1 = encryptCredentials({ apiKey: "secret-val" }, aad);

    process.env.CREDENTIAL_KEY_VERSION = "v2";
    process.env.CREDENTIAL_ENCRYPTION_KEYS = JSON.stringify({ v1: keyV1, v2: keyV2 });

    const { rotated, changed } = rotateEncryptedCredentials(encryptedV1, aad);
    expect(changed).toBe(true);
    expect(JSON.parse(rotated).keyVersion).toBe("v2");
    expect(decryptCredentials(rotated, aad)).toEqual({ apiKey: "secret-val" });

    const secondPass = rotateEncryptedCredentials(rotated, aad);
    expect(secondPass.changed).toBe(false);
  });
});

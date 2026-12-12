import crypto from "node:crypto";
import { InternalError, ValidationError } from "@/lib/errors";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const KEY_LENGTH = 32;

export interface EncryptedEnvelope {
  v: 1;
  alg: "AES-256-GCM-ENVELOPE";
  keyVersion: string;
  wrappedDek: {
    iv: string;
    tag: string;
    data: string;
  };
  payload: {
    iv: string;
    tag: string;
    data: string;
  };
}

function decodeKeyMaterial(raw: string): Buffer {
  const trimmed = raw.trim();
  // Support 64-char hex or base64 encoding of 32 bytes
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, "hex");
  }
  const base64Buf = Buffer.from(trimmed, "base64");
  if (base64Buf.length === KEY_LENGTH) {
    return base64Buf;
  }
  // If a longer/arbitrary passphrase is set in local dev, derive 32 bytes deterministically via SHA-256
  // while preferring exact 32-byte keys in production.
  if (process.env.NODE_ENV === "production") {
    throw new InternalError(
      "CREDENTIAL_ENCRYPTION_KEY must be a 32-byte base64 string or 64-character hex string in production",
    );
  }
  return crypto.createHash("sha256").update(trimmed, "utf8").digest();
}

function getMasterKeyMap(): { activeVersion: string; keys: Map<string, Buffer> } {
  const activeVersion = (process.env.CREDENTIAL_KEY_VERSION || "v1").trim();
  const keys = new Map<string, Buffer>();

  const multiJson = process.env.CREDENTIAL_ENCRYPTION_KEYS;
  if (multiJson) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(multiJson);
    } catch (error) {
      throw new InternalError("Invalid CREDENTIAL_ENCRYPTION_KEYS JSON", error);
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new InternalError(
        "CREDENTIAL_ENCRYPTION_KEYS must be a JSON object mapping versions to keys",
      );
    }
    for (const [version, keyStr] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof keyStr === "string" && keyStr.trim().length > 0) {
        keys.set(version, decodeKeyMaterial(keyStr));
      }
    }
  }

  const primaryKey = process.env.CREDENTIAL_ENCRYPTION_KEY;
  if (primaryKey && primaryKey.trim().length > 0 && !keys.has(activeVersion)) {
    keys.set(activeVersion, decodeKeyMaterial(primaryKey));
  }

  if (!keys.has(activeVersion)) {
    throw new InternalError(
      `Missing master encryption key for active key version "${activeVersion}"`,
    );
  }

  return { activeVersion, keys };
}

function encryptWithKey(
  key: Buffer,
  plaintext: Buffer,
  aad: Buffer,
): {
  iv: string;
  tag: string;
  data: string;
} {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  cipher.setAAD(aad);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    data: encrypted.toString("base64"),
  };
}

function decryptWithKey(
  key: Buffer,
  block: { iv: string; tag: string; data: string },
  aad: Buffer,
): Buffer {
  const iv = Buffer.from(block.iv, "base64");
  const tag = Buffer.from(block.tag, "base64");
  const data = Buffer.from(block.data, "base64");

  if (iv.length !== IV_LENGTH || tag.length !== 16) {
    throw new ValidationError(
      "Malformed encrypted credential payload",
      undefined,
      "INVALID_CIPHERTEXT",
    );
  }

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAAD(aad);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]);
}

export function encryptCredentials(
  credentials: Record<string, unknown>,
  aadContext: string,
): string {
  const { activeVersion, keys } = getMasterKeyMap();
  const kek = keys.get(activeVersion);
  if (!kek) {
    throw new InternalError(`Encryption key version "${activeVersion}" is not configured`);
  }

  const dek = crypto.randomBytes(KEY_LENGTH);
  try {
    const plaintext = Buffer.from(JSON.stringify(credentials), "utf8");
    const payloadBlock = encryptWithKey(dek, plaintext, Buffer.from(aadContext, "utf8"));
    const wrappedDekBlock = encryptWithKey(
      kek,
      dek,
      Buffer.from(`dockmore:dek:${activeVersion}:${aadContext}`, "utf8"),
    );

    const envelope: EncryptedEnvelope = {
      v: 1,
      alg: "AES-256-GCM-ENVELOPE",
      keyVersion: activeVersion,
      wrappedDek: wrappedDekBlock,
      payload: payloadBlock,
    };

    return JSON.stringify(envelope);
  } finally {
    dek.fill(0);
  }
}

export function decryptCredentials<T extends Record<string, unknown>>(
  encryptedPayload: string,
  aadContext: string,
): T {
  let envelope: EncryptedEnvelope;
  try {
    envelope = JSON.parse(encryptedPayload) as EncryptedEnvelope;
  } catch (_error) {
    throw new ValidationError(
      "Invalid encrypted credential format",
      undefined,
      "INVALID_CIPHERTEXT",
    );
  }

  if (
    // !envelope ||
    envelope?.v !== 1 ||
    envelope.alg !== "AES-256-GCM-ENVELOPE" ||
    typeof envelope.keyVersion !== "string" ||
    !envelope.wrappedDek ||
    !envelope.payload
  ) {
    throw new ValidationError(
      "Unsupported encrypted credential envelope",
      undefined,
      "INVALID_CIPHERTEXT",
    );
  }

  const { keys } = getMasterKeyMap();
  const kek = keys.get(envelope.keyVersion);
  if (!kek) {
    throw new InternalError(`Decryption key version "${envelope.keyVersion}" is not configured`);
  }

  let dek: Buffer | null = null;
  try {
    dek = decryptWithKey(
      kek,
      envelope.wrappedDek,
      Buffer.from(`dockmore:dek:${envelope.keyVersion}:${aadContext}`, "utf8"),
    );
    const plaintext = decryptWithKey(dek, envelope.payload, Buffer.from(aadContext, "utf8"));
    return JSON.parse(plaintext.toString("utf8")) as T;
  } catch (error) {
    if (error instanceof ValidationError || error instanceof InternalError) {
      throw error;
    }
    throw new ValidationError(
      "Failed to decrypt or authenticate credentials",
      undefined,
      "DECRYPTION_FAILED",
    );
  } finally {
    dek?.fill(0);
  }
}

export function rotateEncryptedCredentials(
  encryptedPayload: string,
  aadContext: string,
): { rotated: string; changed: boolean } {
  const envelope = JSON.parse(encryptedPayload) as EncryptedEnvelope;
  const { activeVersion } = getMasterKeyMap();
  if (envelope.keyVersion === activeVersion) {
    return { rotated: encryptedPayload, changed: false };
  }
  const decrypted = decryptCredentials<Record<string, unknown>>(encryptedPayload, aadContext);
  return {
    rotated: encryptCredentials(decrypted, aadContext),
    changed: true,
  };
}

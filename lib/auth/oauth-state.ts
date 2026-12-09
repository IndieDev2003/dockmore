import crypto from "node:crypto";
import { decryptCredentials, encryptCredentials } from "@/lib/crypto/encryption";

export const OAUTH_STATE_MAX_AGE_SECONDS = 10 * 60;
export const OAUTH_STATE_MAX_AGE_MS = OAUTH_STATE_MAX_AGE_SECONDS * 1000;

export interface OAuthStateCookiePayload {
  state: string;
  codeVerifier: string;
  customName?: string;
  workspaceId: string;
  issuedAt: number;
  [key: string]: unknown;
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
  return { codeVerifier, codeChallenge };
}

export function getOAuthStateCookieName(providerSlug: string): string {
  const sanitized = providerSlug.replace(/[^a-z0-9_-]/gi, "_").toLowerCase();
  return `dockmore_${sanitized}_oauth_state`;
}

export function buildOAuthStateAad(providerKey: string, userId: string): string {
  return `dockmore:oauth:${providerKey}:${userId}`;
}

export function createOAuthStatePayload(params: {
  providerKey: string;
  userId: string;
  workspaceId: string;
  customName?: string;
}): {
  state: string;
  codeVerifier: string;
  codeChallenge: string;
  encryptedCookie: string;
} {
  const state = crypto.randomBytes(24).toString("base64url");
  const { codeVerifier, codeChallenge } = generatePkcePair();
  const payload: OAuthStateCookiePayload = {
    state,
    codeVerifier,
    customName: params.customName,
    workspaceId: params.workspaceId,
    issuedAt: Date.now(),
  };

  const encryptedCookie = encryptCredentials(
    payload as unknown as Record<string, unknown>,
    buildOAuthStateAad(params.providerKey, params.userId),
  );

  return { state, codeVerifier, codeChallenge, encryptedCookie };
}

export type VerifyOAuthStateResult =
  | {
      valid: true;
      codeVerifier: string;
      customName?: string;
      workspaceId: string;
    }
  | {
      valid: false;
      reason: "decrypt_failed" | "state_mismatch" | "expired";
    };

export function verifyOAuthStatePayload(params: {
  providerKey: string;
  userId: string;
  encryptedCookie: string;
  returnedState: string;
}): VerifyOAuthStateResult {
  let stored: OAuthStateCookiePayload;
  try {
    stored = decryptCredentials<OAuthStateCookiePayload>(
      params.encryptedCookie,
      buildOAuthStateAad(params.providerKey, params.userId),
    );
  } catch {
    return { valid: false, reason: "decrypt_failed" };
  }

  if (typeof stored.state !== "string" || typeof stored.codeVerifier !== "string") {
    return { valid: false, reason: "decrypt_failed" };
  }

  const expectedBuf = Buffer.from(stored.state, "utf8");
  const returnedBuf = Buffer.from(params.returnedState, "utf8");
  const stateValid =
    expectedBuf.length === returnedBuf.length && crypto.timingSafeEqual(expectedBuf, returnedBuf);

  if (!stateValid) {
    return { valid: false, reason: "state_mismatch" };
  }

  if (
    typeof stored.issuedAt !== "number" ||
    Date.now() - stored.issuedAt > OAUTH_STATE_MAX_AGE_MS
  ) {
    return { valid: false, reason: "expired" };
  }

  return {
    valid: true,
    codeVerifier: stored.codeVerifier,
    customName: stored.customName,
    workspaceId: stored.workspaceId,
  };
}

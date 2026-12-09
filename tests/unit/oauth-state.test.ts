import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createOAuthStatePayload,
  generatePkcePair,
  getOAuthStateCookieName,
  verifyOAuthStatePayload,
} from "@/lib/auth/oauth-state";

describe("OAuth PKCE & encrypted state helpers", () => {
  beforeEach(() => {
    process.env.CREDENTIAL_ENCRYPTION_KEY =
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  });

  it("generates S256 PKCE verifier/challenge pairs and cookie names", () => {
    const pair = generatePkcePair();
    expect(pair.codeVerifier.length).toBeGreaterThan(30);
    expect(pair.codeChallenge.length).toBeGreaterThan(30);
    expect(pair.codeChallenge).not.toBe(pair.codeVerifier);
    expect(getOAuthStateCookieName("dropbox")).toBe("dockmore_dropbox_oauth_state");
  });

  it("verifies encrypted state bound to user and provider", () => {
    const created = createOAuthStatePayload({
      providerKey: "dropbox",
      userId: "user-123",
      workspaceId: "ws-456",
      customName: "Work Dropbox",
    });

    const ok = verifyOAuthStatePayload({
      providerKey: "dropbox",
      userId: "user-123",
      encryptedCookie: created.encryptedCookie,
      returnedState: created.state,
    });
    expect(ok).toEqual({
      valid: true,
      codeVerifier: created.codeVerifier,
      customName: "Work Dropbox",
      workspaceId: "ws-456",
    });

    const wrongUser = verifyOAuthStatePayload({
      providerKey: "dropbox",
      userId: "user-999",
      encryptedCookie: created.encryptedCookie,
      returnedState: created.state,
    });
    expect(wrongUser).toEqual({ valid: false, reason: "decrypt_failed" });

    const wrongProvider = verifyOAuthStatePayload({
      providerKey: "box",
      userId: "user-123",
      encryptedCookie: created.encryptedCookie,
      returnedState: created.state,
    });
    expect(wrongProvider).toEqual({ valid: false, reason: "decrypt_failed" });

    const badState = verifyOAuthStatePayload({
      providerKey: "dropbox",
      userId: "user-123",
      encryptedCookie: created.encryptedCookie,
      returnedState: "tampered-state",
    });
    expect(badState).toEqual({ valid: false, reason: "state_mismatch" });
  });

  it("rejects expired OAuth state cookies", () => {
    const nowSpy = vi.spyOn(Date, "now").mockReturnValue(1_000_000);
    const created = createOAuthStatePayload({
      providerKey: "onedrive",
      userId: "user-1",
      workspaceId: "ws-1",
    });

    nowSpy.mockReturnValue(1_000_000 + 11 * 60 * 1000);
    const expired = verifyOAuthStatePayload({
      providerKey: "onedrive",
      userId: "user-1",
      encryptedCookie: created.encryptedCookie,
      returnedState: created.state,
    });
    expect(expired).toEqual({ valid: false, reason: "expired" });
    nowSpy.mockRestore();
  });
});

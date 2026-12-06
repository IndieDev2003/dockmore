import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assertActiveAccountAndWorkspace, assertAdminRole } from "@/lib/authorization/tenant";
import { decryptCredentials, encryptCredentials } from "@/lib/crypto/encryption";
import { buildConnectionAad } from "@/modules/connections/connection.service";
import { isConfiguredAdminEmail } from "@/modules/workspaces/workspace.service";

describe("Multi-Tenant Isolation and Admin Guards", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.CREDENTIAL_ENCRYPTION_KEY = "a".repeat(64);
    process.env.CREDENTIAL_KEY_VERSION = "v1";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("prevents cross-workspace credential decryption via workspace-bound AAD", () => {
    const encrypted = encryptCredentials(
      { accessKeyId: "AKIA_TENANT_A", secretAccessKey: "SECRET_A" },
      buildConnectionAad("workspace-a", "conn-1"),
    );

    expect(() =>
      decryptCredentials(encrypted, buildConnectionAad("workspace-b", "conn-1")),
    ).toThrow(/Failed to decrypt/i);
  });

  it("blocks suspended accounts and suspended workspaces from executing operations", () => {
    expect(() =>
      assertActiveAccountAndWorkspace({ accountStatus: "active" }, { status: "active" }),
    ).not.toThrow();

    expect(() =>
      assertActiveAccountAndWorkspace({ accountStatus: "suspended" }, { status: "active" }),
    ).toThrow(/ACCOUNT_RESTRICTED|suspended/i);

    expect(() =>
      assertActiveAccountAndWorkspace({ accountStatus: "active" }, { status: "suspended" }),
    ).toThrow(/suspended/i);
  });

  it("enforces server-side admin role checks and admin email allowlist", () => {
    expect(() => assertAdminRole({ role: "user" })).toThrow(/Administrator privileges required/i);
    expect(() => assertAdminRole({ role: "admin" })).not.toThrow();

    process.env.DOCKMORE_ADMIN_EMAILS = "ops@dockmore.dev, founder@dockmore.dev";
    expect(isConfiguredAdminEmail("OPS@DOCKMORE.DEV")).toBe(true);
    expect(isConfiguredAdminEmail("customer@example.com")).toBe(false);
  });
});

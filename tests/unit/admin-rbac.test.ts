import { describe, expect, it } from "vitest";
import { hasAdminPermission, isAdminRole } from "@/lib/authorization/admin-rbac";
import { assertAdminPermission } from "@/lib/authorization/tenant";

describe("Admin Role-Based Access Control (RBAC)", () => {
  it("denies all admin capabilities to standard user accounts", () => {
    expect(isAdminRole("user")).toBe(false);
    expect(hasAdminPermission("user", "overview")).toBe(false);
    expect(hasAdminPermission("user", "blog_management")).toBe(false);
    expect(() => assertAdminPermission({ role: "user" }, "overview")).toThrow(
      /Administrator privileges required/i,
    );
  });

  it("enforces fine-grained capability boundaries across admin roles", () => {
    expect(hasAdminPermission("super_admin", "system_settings")).toBe(true);
    expect(hasAdminPermission("super_admin", "billing_management")).toBe(true);

    expect(hasAdminPermission("content_admin", "blog_management")).toBe(true);
    expect(hasAdminPermission("content_admin", "ai_tools")).toBe(true);
    expect(hasAdminPermission("content_admin", "seo_management")).toBe(true);
    expect(hasAdminPermission("content_admin", "billing_management")).toBe(false);
    expect(hasAdminPermission("content_admin", "user_management")).toBe(false);

    expect(hasAdminPermission("support_admin", "support_tickets")).toBe(true);
    expect(hasAdminPermission("support_admin", "blog_management")).toBe(false);

    expect(hasAdminPermission("billing_admin", "billing_management")).toBe(true);
    expect(hasAdminPermission("billing_admin", "plan_management")).toBe(true);
    expect(hasAdminPermission("billing_admin", "ai_tools")).toBe(false);

    expect(() => assertAdminPermission({ role: "content_admin" }, "billing_management")).toThrow(
      /lacks permission/i,
    );
  });
});

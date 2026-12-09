import type { UserRole } from "@/models/user-profile.model";

export type AdminRole = Exclude<UserRole, "user">;

export type AdminCapability =
  | "overview"
  | "system_settings"
  | "user_management"
  | "blog_management"
  | "ai_tools"
  | "support_tickets"
  | "billing_management"
  | "plan_management"
  | "seo_management"
  | "audit_logs";

const ADMIN_ROLES = new Set<string>([
  "super_admin",
  "admin",
  "content_admin",
  "support_admin",
  "billing_admin",
]);

const ROLE_CAPABILITIES: Record<AdminRole, ReadonlySet<AdminCapability>> = {
  super_admin: new Set<AdminCapability>([
    "overview",
    "system_settings",
    "user_management",
    "blog_management",
    "ai_tools",
    "support_tickets",
    "billing_management",
    "plan_management",
    "seo_management",
    "audit_logs",
  ]),
  admin: new Set<AdminCapability>([
    "overview",
    "system_settings",
    "user_management",
    "blog_management",
    "ai_tools",
    "support_tickets",
    "billing_management",
    "plan_management",
    "seo_management",
    "audit_logs",
  ]),
  content_admin: new Set<AdminCapability>([
    "overview",
    "blog_management",
    "ai_tools",
    "seo_management",
  ]),
  support_admin: new Set<AdminCapability>([
    "overview",
    "support_tickets",
    "user_management",
    "audit_logs",
  ]),
  billing_admin: new Set<AdminCapability>([
    "overview",
    "billing_management",
    "plan_management",
    "user_management",
    "audit_logs",
  ]),
};

export function isAdminRole(role: string | undefined | null): role is AdminRole {
  return Boolean(role && ADMIN_ROLES.has(role));
}

export function hasAdminPermission(
  role: UserRole | string | undefined | null,
  capability: AdminCapability,
): boolean {
  if (!isAdminRole(role)) {
    return false;
  }
  return ROLE_CAPABILITIES[role].has(capability);
}

export function listAdminCapabilities(
  role: UserRole | string | undefined | null,
): AdminCapability[] {
  if (!isAdminRole(role)) {
    return [];
  }
  return Array.from(ROLE_CAPABILITIES[role]);
}

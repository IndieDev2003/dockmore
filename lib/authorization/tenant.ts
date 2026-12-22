import type mongoose from "mongoose";
import { redirect } from "next/navigation";
import { cache } from "react";
import { type AuthenticatedUser, getServerSession, requireSession } from "@/lib/auth/session";
import {
  type AdminCapability,
  hasAdminPermission,
  isAdminRole,
} from "@/lib/authorization/admin-rbac";
import { AuthorizationError } from "@/lib/errors";
import type { UserProfileDocument } from "@/models/user-profile.model";
import type { WorkspaceDocument } from "@/models/workspace.model";
import { ensureUserBootstrap } from "@/modules/workspaces/workspace.service";

export interface TenantContext {
  user: AuthenticatedUser;
  session: {
    id: string;
    token: string;
    expiresAt: Date;
    userId: string;
  };
  profile: UserProfileDocument;
  workspace: WorkspaceDocument;
  workspaceId: mongoose.Types.ObjectId;
  workspaceIdStr: string;
}

export function assertActiveAccountAndWorkspace(
  profile: Pick<UserProfileDocument, "accountStatus">,
  workspace: Pick<WorkspaceDocument, "status">,
): void {
  if (profile.accountStatus !== "active") {
    throw new AuthorizationError(
      `Account is currently ${profile.accountStatus.replace(/_/g, " ")}. Restricted operations are disabled.`,
      "ACCOUNT_RESTRICTED",
    );
  }
  if (workspace.status !== "active") {
    throw new AuthorizationError(
      `Workspace is currently ${workspace.status}. Operations are disabled.`,
      "WORKSPACE_SUSPENDED",
    );
  }
}

export function assertAdminRole(profile: Pick<UserProfileDocument, "role">): void {
  if (!isAdminRole(profile.role)) {
    throw new AuthorizationError("Administrator privileges required", "ADMIN_REQUIRED");
  }
}

export function assertAdminPermission(
  profile: Pick<UserProfileDocument, "role">,
  capability: AdminCapability,
): void {
  assertAdminRole(profile);
  if (!hasAdminPermission(profile.role, capability)) {
    throw new AuthorizationError(
      `Role '${profile.role}' lacks permission for '${capability}'`,
      "ADMIN_PERMISSION_DENIED",
    );
  }
}

export async function requireTenantContext(request?: Request): Promise<TenantContext> {
  const sessionCtx = await requireSession(request);
  const { profile, workspace } = await ensureUserBootstrap(sessionCtx.user);
  assertActiveAccountAndWorkspace(profile, workspace);

  return {
    user: sessionCtx.user,
    session: sessionCtx.session,
    profile,
    workspace,
    workspaceId: workspace._id,
    workspaceIdStr: workspace._id.toString(),
  };
}

const resolvePageTenantContext = cache(async (): Promise<TenantContext | null> => {
  const sessionCtx = await getServerSession();
  if (!sessionCtx) {
    return null;
  }
  const { profile, workspace } = await ensureUserBootstrap(sessionCtx.user);
  return {
    user: sessionCtx.user,
    session: sessionCtx.session,
    profile,
    workspace,
    workspaceId: workspace._id,
    workspaceIdStr: workspace._id.toString(),
  };
});

export async function requirePageTenantContext(): Promise<TenantContext> {
  const ctx = await resolvePageTenantContext();
  if (!ctx) {
    redirect("/login");
  }
  return ctx;
}

export async function requireAdminContext(request?: Request): Promise<TenantContext> {
  const ctx = await requireTenantContext(request);
  assertAdminRole(ctx.profile);
  return ctx;
}

export async function requireAdminPermission(
  capability: AdminCapability,
  request?: Request,
): Promise<TenantContext> {
  const ctx = await requireTenantContext(request);
  assertAdminPermission(ctx.profile, capability);
  return ctx;
}

export async function requireAdminPageContext(
  capability?: AdminCapability,
): Promise<TenantContext> {
  const ctx = await requirePageTenantContext();
  if (!isAdminRole(ctx.profile.role)) {
    redirect("/dashboard");
  }
  if (capability && !hasAdminPermission(ctx.profile.role, capability)) {
    redirect("/admin");
  }
  return ctx;
}

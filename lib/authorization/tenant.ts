import type mongoose from "mongoose";
import { redirect } from "next/navigation";
import {
  type AuthenticatedUser,
  getServerSession,
  requireSession,
} from "@/lib/auth/session";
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
  if (profile.role !== "admin") {
    throw new AuthorizationError("Administrator privileges required", "ADMIN_REQUIRED");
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

export async function requirePageTenantContext(): Promise<TenantContext> {
  const sessionCtx = await getServerSession();
  if (!sessionCtx) {
    redirect("/login");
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
}

export async function requireAdminContext(request?: Request): Promise<TenantContext> {
  const ctx = await requireTenantContext(request);
  assertAdminRole(ctx.profile);
  return ctx;
}

export async function requireAdminPageContext(): Promise<TenantContext> {
  const ctx = await requirePageTenantContext();
  if (ctx.profile.role !== "admin") {
    redirect("/dashboard");
  }
  return ctx;
}

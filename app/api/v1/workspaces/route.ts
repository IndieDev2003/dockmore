import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { listUserWorkspaces } from "@/modules/workspaces/workspace.service";

export async function GET(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const workspaces = await listUserWorkspaces(ctx.user.id);
    return apiOk({
      activeWorkspaceId: ctx.workspaceIdStr,
      workspaces,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

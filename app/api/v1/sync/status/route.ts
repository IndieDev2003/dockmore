import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { getWorkspaceSyncOverview } from "@/modules/indexing/indexing.service";

export async function GET(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const status = await getWorkspaceSyncOverview(ctx.workspaceId);
    return apiOk(status);
  } catch (error) {
    return handleApiError(error);
  }
}

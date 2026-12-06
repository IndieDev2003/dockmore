import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { getWorkspaceUsageSummary } from "@/modules/usage/usage.service";

export async function GET(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const summary = await getWorkspaceUsageSummary(ctx.workspaceId);
    return apiOk(summary);
  } catch (error) {
    return handleApiError(error);
  }
}

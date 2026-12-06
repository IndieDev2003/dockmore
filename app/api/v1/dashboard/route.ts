import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { getDashboardSummary } from "@/modules/dashboard/dashboard.service";

export async function GET(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const summary = await getDashboardSummary(ctx.user.id, ctx.workspaceId);
    return apiOk(summary);
  } catch (error) {
    return handleApiError(error);
  }
}

import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { getWorkspaceUsageHistory } from "@/modules/usage/usage.service";

export async function GET(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const limitParam = new URL(request.url).searchParams.get("limit");
    const limit = limitParam ? Number.parseInt(limitParam, 10) : 50;
    const history = await getWorkspaceUsageHistory(
      ctx.workspaceId,
      Number.isNaN(limit) ? 50 : limit,
    );
    return apiOk({ history });
  } catch (error) {
    return handleApiError(error);
  }
}

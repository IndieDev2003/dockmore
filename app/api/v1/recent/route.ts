import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { listRecentFiles } from "@/modules/recent/recent.service";

export async function GET(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const limitParam = new URL(request.url).searchParams.get("limit");
    const limit = limitParam ? Number.parseInt(limitParam, 10) : 50;
    const items = await listRecentFiles(ctx.workspaceId, Number.isNaN(limit) ? 50 : limit);
    return apiOk({ items });
  } catch (error) {
    return handleApiError(error);
  }
}

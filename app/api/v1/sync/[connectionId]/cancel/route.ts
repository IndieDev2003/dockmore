import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { cancelConnectionSync } from "@/modules/indexing/indexing.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ connectionId: string }> },
) {
  try {
    const ctx = await requireTenantContext(request);
    const { connectionId } = await context.params;
    const result = await cancelConnectionSync(ctx.workspaceId, connectionId);
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}

import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { markNotificationRead } from "@/modules/notifications/notification.service";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext(request);
    const { id } = await context.params;
    const result = await markNotificationRead(ctx.workspaceId, id);
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}

import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { listWorkspaceNotifications } from "@/modules/notifications/notification.service";

export async function GET(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const data = await listWorkspaceNotifications(ctx.workspaceId);
    return apiOk(data);
  } catch (error) {
    return handleApiError(error);
  }
}

import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { markAllNotificationsRead } from "@/modules/notifications/notification.service";

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const result = await markAllNotificationsRead(ctx.workspaceId);
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}

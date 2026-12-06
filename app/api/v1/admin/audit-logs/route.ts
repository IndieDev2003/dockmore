import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminContext } from "@/lib/authorization/tenant";
import { listAdminAuditLogs } from "@/modules/admin/admin.service";

export async function GET(request: Request) {
  try {
    await requireAdminContext(request);
    const limitParam = new URL(request.url).searchParams.get("limit");
    const limit = limitParam ? Number.parseInt(limitParam, 10) : 50;
    const logs = await listAdminAuditLogs(Number.isNaN(limit) ? 50 : limit);
    return apiOk({ logs });
  } catch (error) {
    return handleApiError(error);
  }
}

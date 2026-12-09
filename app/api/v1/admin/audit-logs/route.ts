import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { listAdminAuditLogs } from "@/modules/admin/admin.service";

export async function GET(request: Request) {
  try {
    await requireAdminPermission("audit_logs", request);
    const limitParam = new URL(request.url).searchParams.get("limit");
    const limit = limitParam ? Number.parseInt(limitParam, 10) : 50;
    const logs = await listAdminAuditLogs(Number.isNaN(limit) ? 50 : limit);
    return apiOk({ logs });
  } catch (error) {
    return handleApiError(error);
  }
}

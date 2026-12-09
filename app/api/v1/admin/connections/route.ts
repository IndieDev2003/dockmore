import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { listAdminConnections } from "@/modules/admin/admin.service";

export async function GET(request: Request) {
  try {
    await requireAdminPermission("overview", request);
    const limitParam = new URL(request.url).searchParams.get("limit");
    const limit = limitParam ? Number.parseInt(limitParam, 10) : 60;
    const connections = await listAdminConnections(Number.isNaN(limit) ? 60 : limit);
    return apiOk({ connections });
  } catch (error) {
    return handleApiError(error);
  }
}

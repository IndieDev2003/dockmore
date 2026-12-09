import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { listAdminWorkspaces } from "@/modules/admin/admin.service";

export async function GET(request: Request) {
  try {
    await requireAdminPermission("user_management", request);
    const { searchParams } = new URL(request.url);
    const page = Number.parseInt(searchParams.get("page") ?? "1", 10);
    const pageSize = Number.parseInt(searchParams.get("pageSize") ?? "50", 10);
    const result = await listAdminWorkspaces(
      Number.isNaN(page) ? 1 : page,
      Number.isNaN(pageSize) ? 50 : pageSize,
    );
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}

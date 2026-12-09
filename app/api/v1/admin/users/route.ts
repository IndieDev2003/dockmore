import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { listAdminUsers } from "@/modules/admin/admin.service";

export async function GET(request: Request) {
  try {
    await requireAdminPermission("user_management", request);
    const { searchParams } = new URL(request.url);
    const page = Number.parseInt(searchParams.get("page") ?? "1", 10);
    const pageSize = Number.parseInt(searchParams.get("pageSize") ?? "50", 10);
    const search = searchParams.get("search") ?? undefined;
    const result = await listAdminUsers({
      page: Number.isNaN(page) ? 1 : page,
      pageSize: Number.isNaN(pageSize) ? 50 : pageSize,
      search,
    });
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}

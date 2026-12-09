import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { getAdminOverview } from "@/modules/admin/admin.service";

export async function GET(request: Request) {
  try {
    await requireAdminPermission("overview", request);
    const overview = await getAdminOverview();
    return apiOk(overview);
  } catch (error) {
    return handleApiError(error);
  }
}

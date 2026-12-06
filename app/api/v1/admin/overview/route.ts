import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminContext } from "@/lib/authorization/tenant";
import { getAdminOverview } from "@/modules/admin/admin.service";

export async function GET(request: Request) {
  try {
    await requireAdminContext(request);
    const overview = await getAdminOverview();
    return apiOk(overview);
  } catch (error) {
    return handleApiError(error);
  }
}

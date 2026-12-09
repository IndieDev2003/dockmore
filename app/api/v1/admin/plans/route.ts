import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { listAdminPlans } from "@/modules/admin/admin.service";

export async function GET(request: Request) {
  try {
    await requireAdminPermission("plan_management", request);
    const plans = await listAdminPlans();
    return apiOk({ plans });
  } catch (error) {
    return handleApiError(error);
  }
}

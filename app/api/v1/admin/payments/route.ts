import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { listAdminPayments } from "@/modules/admin/admin.service";

export async function GET(request: Request) {
  try {
    await requireAdminPermission("billing_management", request);
    const limitParam = new URL(request.url).searchParams.get("limit");
    const limit = limitParam ? Number.parseInt(limitParam, 10) : 50;
    const result = await listAdminPayments(Number.isNaN(limit) ? 50 : limit);
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}

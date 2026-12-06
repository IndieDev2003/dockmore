import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { listWorkspacePayments } from "@/modules/billing/billing.service";

export async function GET(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const payments = await listWorkspacePayments(ctx.workspaceId);
    return apiOk({ payments });
  } catch (error) {
    return handleApiError(error);
  }
}

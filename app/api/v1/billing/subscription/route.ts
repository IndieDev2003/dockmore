import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { getWorkspaceSubscriptionDetails } from "@/modules/billing/billing.service";

export async function GET(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const details = await getWorkspaceSubscriptionDetails(ctx.workspaceId);
    return apiOk(details);
  } catch (error) {
    return handleApiError(error);
  }
}

import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { createBillingPortalForWorkspace } from "@/modules/billing/billing.service";

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin;
    const portal = await createBillingPortalForWorkspace({
      workspaceId: ctx.workspaceId,
      returnUrl: `${appUrl.replace(/\/+$/, "")}/billing`,
    });
    return apiOk(portal);
  } catch (error) {
    return handleApiError(error);
  }
}

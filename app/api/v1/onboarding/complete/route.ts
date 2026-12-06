import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { completeUserOnboarding } from "@/modules/workspaces/workspace.service";

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const result = await completeUserOnboarding(ctx.user.id);
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}

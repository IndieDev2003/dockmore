import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { testUserConnection } from "@/modules/connections/connection.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "connections:validate", ctx.workspaceIdStr, {
      limit: 30,
      windowSeconds: 60,
    });
    const { id } = await context.params;
    const result = await testUserConnection(ctx.user.id, ctx.workspaceId, id);
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}

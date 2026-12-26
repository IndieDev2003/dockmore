import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { updateConnectionSchema } from "@/lib/validation/schemas";
import {
  disconnectUserConnection,
  getUserConnection,
  updateUserConnection,
} from "@/modules/connections/connection.service";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "connections:get", ctx.workspaceIdStr);
    const { id } = await context.params;
    const connection = await getUserConnection(ctx.workspaceId, id);
    return apiOk({ connection });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "connections:update", ctx.workspaceIdStr, {
      limit: 30,
      windowSeconds: 60,
    });
    const { id } = await context.params;
    const body: unknown = await request.json();
    const parsed = updateConnectionSchema.parse(body);

    const connection = await updateUserConnection({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      connectionId: id,
      name: parsed.name,
      storageBudgetBytes: parsed.storageBudgetBytes,
      config: parsed.config,
    });

    return apiOk({ connection });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "connections:delete", ctx.workspaceIdStr, {
      limit: 20,
      windowSeconds: 60,
    });
    const { id } = await context.params;
    const result = await disconnectUserConnection(ctx.user.id, ctx.workspaceId, id);
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}

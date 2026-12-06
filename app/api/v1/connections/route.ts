import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { createConnectionSchema } from "@/lib/validation/schemas";
import {
  createS3Connection,
  listUserConnections,
} from "@/modules/connections/connection.service";

export async function GET(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "connections:list", ctx.workspaceIdStr);
    const connections = await listUserConnections(ctx.workspaceId);
    return apiOk({ connections });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "connections:create", ctx.workspaceIdStr, {
      limit: 20,
      windowSeconds: 60,
    });
    const body: unknown = await request.json();
    const parsed = createConnectionSchema.parse(body);

    const result = await createS3Connection({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      name: parsed.name,
      config: parsed.config,
    });

    return apiOk(result, 201);
  } catch (error) {
    return handleApiError(error);
  }
}

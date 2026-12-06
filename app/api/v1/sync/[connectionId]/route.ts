import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import {
  getConnectionSyncStatus,
  runConnectionSync,
} from "@/modules/indexing/indexing.service";

export async function GET(
  request: Request,
  context: { params: Promise<{ connectionId: string }> },
) {
  try {
    const ctx = await requireTenantContext(request);
    const { connectionId } = await context.params;
    const status = await getConnectionSyncStatus(ctx.workspaceId, connectionId);
    return apiOk(status);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ connectionId: string }> },
) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "sync:run", ctx.workspaceIdStr, {
      limit: 20,
      windowSeconds: 60,
    });
    const { connectionId } = await context.params;
    let forceFull = false;
    try {
      const body = (await request.json()) as { forceFull?: boolean };
      forceFull = Boolean(body?.forceFull);
    } catch {
      // Optional JSON body
    }

    const result = await runConnectionSync({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      connectionId,
      mode: "manual",
      forceFull,
    });
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}

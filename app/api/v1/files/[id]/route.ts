import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { ValidationError } from "@/lib/errors";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { renameItemSchema } from "@/lib/validation/schemas";
import {
  deleteItem,
  getFileMetadata,
  renameItem,
} from "@/modules/files/file.service";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "files:get", ctx.workspaceIdStr);
    const { id } = await context.params;
    const providerFileId = decodeURIComponent(id);
    const connectionId = new URL(request.url).searchParams.get("connectionId")?.trim();
    if (!connectionId) {
      throw new ValidationError("connectionId query parameter is required");
    }

    const file = await getFileMetadata({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      connectionId,
      providerFileId,
    });
    return apiOk({ file });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "files:rename", ctx.workspaceIdStr, {
      limit: 60,
      windowSeconds: 60,
    });
    const { id } = await context.params;
    const providerFileId = decodeURIComponent(id);
    const body: unknown = await request.json();
    const parsed = renameItemSchema.parse(body);

    const file = await renameItem({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      connectionId: parsed.connectionId,
      providerFileId,
      newName: parsed.name,
    });
    return apiOk({ file });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "files:delete", ctx.workspaceIdStr, {
      limit: 60,
      windowSeconds: 60,
    });
    const { id } = await context.params;
    const providerFileId = decodeURIComponent(id);
    const connectionId = new URL(request.url).searchParams.get("connectionId")?.trim();
    if (!connectionId) {
      throw new ValidationError("connectionId query parameter is required");
    }

    await deleteItem({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      connectionId,
      providerFileId,
    });
    return apiOk({ deleted: true, providerFileId });
  } catch (error) {
    return handleApiError(error);
  }
}

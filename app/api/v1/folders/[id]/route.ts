import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { ValidationError } from "@/lib/errors";
import { renameItemSchema } from "@/lib/validation/schemas";
import { deleteItem, renameItem } from "@/modules/files/file.service";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext(request);
    const { id } = await context.params;
    const providerFileId = decodeURIComponent(id);
    const body: unknown = await request.json();
    const parsed = renameItemSchema.parse(body);

    const folder = await renameItem({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      connectionId: parsed.connectionId,
      providerFileId,
      newName: parsed.name,
    });
    return apiOk({ folder });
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

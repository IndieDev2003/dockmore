import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { ValidationError } from "@/lib/errors";
import { getFileMetadata } from "@/modules/files/file.service";

export async function GET(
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

    const metadata = await getFileMetadata({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      connectionId,
      providerFileId,
    });
    return apiOk({ metadata });
  } catch (error) {
    return handleApiError(error);
  }
}

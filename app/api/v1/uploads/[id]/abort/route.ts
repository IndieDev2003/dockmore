import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { abortUploadSession } from "@/modules/uploads/upload.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext(request);
    const { id } = await context.params;
    const result = await abortUploadSession({
      workspaceId: ctx.workspaceId,
      uploadSessionId: id,
    });
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}

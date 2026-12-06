import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { uploadInitSchema } from "@/lib/validation/schemas";
import { initUploadSession } from "@/modules/uploads/upload.service";

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "uploads:init", ctx.workspaceIdStr, {
      limit: 60,
      windowSeconds: 60,
    });
    const body: unknown = await request.json();
    const parsed = uploadInitSchema.parse(body);

    const session = await initUploadSession({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      connectionId: parsed.connectionId,
      parentId: parsed.parentId,
      fileName: parsed.fileName,
      mimeType: parsed.mimeType,
      size: parsed.size,
      multipart: parsed.multipart,
    });

    return apiOk(session, 201);
  } catch (error) {
    return handleApiError(error);
  }
}

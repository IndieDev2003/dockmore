import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { uploadCompleteSchema } from "@/lib/validation/schemas";
import { completeUploadSession } from "@/modules/uploads/upload.service";

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    const body: unknown = await request.json();
    const parsed = uploadCompleteSchema.parse(body);

    const file = await completeUploadSession({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      uploadSessionId: parsed.uploadSessionId,
      parts: parsed.parts,
    });

    return apiOk({ file });
  } catch (error) {
    return handleApiError(error);
  }
}

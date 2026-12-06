import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { ValidationError } from "@/lib/errors";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { safeNameSchema } from "@/lib/validation/schemas";
import { serverUploadFile } from "@/modules/uploads/upload.service";

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "files:upload", ctx.workspaceIdStr, {
      limit: 40,
      windowSeconds: 60,
    });
    const formData = await request.formData();

    const file = formData.get("file");
    const connectionId = String(formData.get("connectionId") ?? "").trim();
    const parentIdRaw = formData.get("parentId");
    const parentId =
      typeof parentIdRaw === "string" && parentIdRaw.trim() ? parentIdRaw.trim() : undefined;

    if (!connectionId) {
      throw new ValidationError("connectionId is required");
    }
    if (!(file instanceof File)) {
      throw new ValidationError("A valid file upload is required");
    }

    const fileName = safeNameSchema.parse(file.name);
    const buffer = Buffer.from(await file.arrayBuffer());

    const uploaded = await serverUploadFile({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      connectionId,
      parentId,
      fileName,
      mimeType: file.type || "application/octet-stream",
      buffer,
    });

    return apiOk({ file: uploaded }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}

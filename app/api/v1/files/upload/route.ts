import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireSession } from "@/lib/auth/session";
import { ValidationError } from "@/lib/errors";
import { safeNameSchema } from "@/lib/validation/schemas";
import { serverUploadFile } from "@/modules/uploads/upload.service";

export async function POST(request: Request) {
  try {
    const { user } = await requireSession(request);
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
      userId: user.id,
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

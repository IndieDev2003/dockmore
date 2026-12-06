import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireSession } from "@/lib/auth/session";
import { uploadInitSchema } from "@/lib/validation/schemas";
import { initUploadSession } from "@/modules/uploads/upload.service";

export async function POST(request: Request) {
  try {
    const { user } = await requireSession(request);
    const body: unknown = await request.json();
    const parsed = uploadInitSchema.parse(body);

    const session = await initUploadSession({
      userId: user.id,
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

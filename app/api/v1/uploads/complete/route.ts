import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireSession } from "@/lib/auth/session";
import { uploadCompleteSchema } from "@/lib/validation/schemas";
import { completeUploadSession } from "@/modules/uploads/upload.service";

export async function POST(request: Request) {
  try {
    const { user } = await requireSession(request);
    const body: unknown = await request.json();
    const parsed = uploadCompleteSchema.parse(body);

    const file = await completeUploadSession({
      userId: user.id,
      uploadSessionId: parsed.uploadSessionId,
      parts: parsed.parts,
    });

    return apiOk({ file });
  } catch (error) {
    return handleApiError(error);
  }
}

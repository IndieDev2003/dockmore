import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireSession } from "@/lib/auth/session";
import { abortUploadSession } from "@/modules/uploads/upload.service";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const result = await abortUploadSession({
      userId: user.id,
      uploadSessionId: id,
    });
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}

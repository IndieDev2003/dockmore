import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireSession } from "@/lib/auth/session";
import { cancelConnectionSync } from "@/modules/indexing/indexing.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ connectionId: string }> },
) {
  try {
    const { user } = await requireSession(request);
    const { connectionId } = await context.params;
    const result = await cancelConnectionSync(user.id, connectionId);
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}

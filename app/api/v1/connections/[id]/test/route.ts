import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireSession } from "@/lib/auth/session";
import { testUserConnection } from "@/modules/connections/connection.service";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const result = await testUserConnection(user.id, id);
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}

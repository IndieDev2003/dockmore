import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireSession } from "@/lib/auth/session";
import { retryUserTransfer } from "@/modules/transfers/transfer.service";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const result = await retryUserTransfer(user.id, id);
    return apiOk(result, 202);
  } catch (error) {
    return handleApiError(error);
  }
}

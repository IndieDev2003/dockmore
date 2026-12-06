import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireSession } from "@/lib/auth/session";
import { cancelUserTransfer } from "@/modules/transfers/transfer.service";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const transfer = await cancelUserTransfer(user.id, id);
    return apiOk({ transfer });
  } catch (error) {
    return handleApiError(error);
  }
}

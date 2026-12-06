import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireSession } from "@/lib/auth/session";
import { deleteUserTransferRecord, getUserTransfer } from "@/modules/transfers/transfer.service";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const transfer = await getUserTransfer(user.id, id);
    return apiOk({ transfer });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const result = await deleteUserTransferRecord(user.id, id);
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}

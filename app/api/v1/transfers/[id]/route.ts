import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import {
  deleteUserTransferRecord,
  getUserTransfer,
} from "@/modules/transfers/transfer.service";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext(request);
    const { id } = await context.params;
    const transfer = await getUserTransfer(ctx.workspaceId, id);
    return apiOk({ transfer });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext(request);
    const { id } = await context.params;
    const result = await deleteUserTransferRecord(ctx.workspaceId, id);
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}

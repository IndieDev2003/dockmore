import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { cancelUserTransfer } from "@/modules/transfers/transfer.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext(request);
    const { id } = await context.params;
    const transfer = await cancelUserTransfer(ctx.workspaceId, id);
    return apiOk({ transfer });
  } catch (error) {
    return handleApiError(error);
  }
}

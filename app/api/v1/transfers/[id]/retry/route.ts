import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { retryUserTransfer } from "@/modules/transfers/transfer.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext(request);
    const { id } = await context.params;
    const result = await retryUserTransfer(ctx.user.id, ctx.workspaceId, id);
    return apiOk(result, 202);
  } catch (error) {
    return handleApiError(error);
  }
}

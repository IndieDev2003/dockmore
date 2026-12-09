import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { getWorkspaceTicketDetail, reopenWorkspaceTicket } from "@/modules/support/support.service";

const patchTicketSchema = z.object({
  action: z.literal("reopen"),
});

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireTenantContext(request);
    const { id } = await context.params;
    const detail = await getWorkspaceTicketDetail(ctx.workspaceId, id);
    return apiOk(detail);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireTenantContext(request);
    const { id } = await context.params;
    const body: unknown = await request.json();
    patchTicketSchema.parse(body);
    const updated = await reopenWorkspaceTicket({
      userId: ctx.user.id,
      workspaceId: ctx.workspaceId,
      ticketId: id,
    });
    return apiOk(updated);
  } catch (error) {
    return handleApiError(error);
  }
}

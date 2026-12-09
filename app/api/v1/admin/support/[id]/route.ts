import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { getAdminTicketDetail, updateAdminTicket } from "@/modules/support/support.service";

const updateSchema = z.object({
  status: z
    .enum([
      "open",
      "in_progress",
      "waiting_for_customer",
      "waiting_for_support",
      "resolved",
      "closed",
    ])
    .optional(),
  priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
  assignedAdminId: z.string().nullable().optional(),
});

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdminPermission("support_tickets", request);
    const { id } = await context.params;
    const detail = await getAdminTicketDetail(id);
    return apiOk(detail);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAdminPermission("support_tickets", request);
    const { id } = await context.params;
    const body: unknown = await request.json();
    const parsed = updateSchema.parse(body);

    const updated = await updateAdminTicket({
      adminUserId: ctx.user.id,
      ticketId: id,
      ...parsed,
    });
    return apiOk(updated);
  } catch (error) {
    return handleApiError(error);
  }
}

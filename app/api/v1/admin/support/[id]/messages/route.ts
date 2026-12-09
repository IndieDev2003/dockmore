import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireAdminPermission } from "@/lib/authorization/tenant";
import { addAdminTicketMessage } from "@/modules/support/support.service";

const replySchema = z.object({
  body: z.string().trim().min(1).max(10000),
  isInternalNote: z.boolean().default(false),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAdminPermission("support_tickets", request);
    const { id } = await context.params;
    const raw: unknown = await request.json();
    const parsed = replySchema.parse(raw);

    const message = await addAdminTicketMessage({
      adminUserId: ctx.user.id,
      adminName: ctx.user.name,
      ticketId: id,
      body: parsed.body,
      isInternalNote: parsed.isInternalNote,
    });
    return apiOk({ message }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}

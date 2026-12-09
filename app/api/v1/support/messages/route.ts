import { z } from "zod";
import { apiOk, handleApiError } from "@/lib/api/handler";
import { requireTenantContext } from "@/lib/authorization/tenant";
import { enforceApiRateLimit } from "@/lib/security/rate-limit";
import { addCustomerTicketMessage } from "@/modules/support/support.service";

const createMessageSchema = z.object({
  ticketId: z.string().trim().min(1),
  body: z.string().trim().min(1).max(10000),
  attachments: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(180),
        mimeType: z.string().trim().min(1).max(120),
        size: z
          .number()
          .int()
          .min(0)
          .max(10 * 1024 * 1024),
      }),
    )
    .max(5)
    .optional(),
});

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext(request);
    await enforceApiRateLimit(request, "support-message", ctx.user.id, {
      limit: 30,
      windowSeconds: 300,
    });
    const raw: unknown = await request.json();
    const parsed = createMessageSchema.parse(raw);

    const message = await addCustomerTicketMessage({
      userId: ctx.user.id,
      userName: ctx.user.name,
      workspaceId: ctx.workspaceId,
      ticketId: parsed.ticketId,
      body: parsed.body,
      attachments: parsed.attachments,
    });

    return apiOk({ message }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
